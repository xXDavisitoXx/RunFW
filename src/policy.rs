pub mod discovery;

use crate::{Result, ensure};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::net::IpAddr;

pub const DEFAULT_TABLE: &str = "runfw";

const MAX_RULES: usize = 1000;
const MAX_RULE_BYTES: usize = 512 * 1024;

const WEB_RULE: &str = "runfw-web-access";

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Policy {
    pub objects: Vec<Object>,
    pub rules: Vec<Rule>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    drop_by_default: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Object {
    id: String,
    name: String,
    kind: String,
    #[serde(default)]
    value: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    members: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    tags: Vec<String>,
    comment: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    icon: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    color: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Rule {
    id: String,
    name: String,
    chain: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    family: String,
    src: Operand,
    dst: Operand,
    service: Operand,
    input: String,
    output: String,
    action: String,
    target: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    ct: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    tcp_flags: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    negate: Vec<String>,
    log: bool,
    #[serde(default = "default_counter")]
    counter: bool,
    enabled: bool,
    comment: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged, deny_unknown_fields)]
enum Operand {
    Reference(String),
    Multiple(Vec<Operand>),
    Inline { kind: String, value: String },
}

fn valid_id(id: &str) -> bool {
    (1..=36).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
}

fn default_counter() -> bool { true }

fn valid_text(name: &str, comment: &str) -> bool {
    !name.trim().is_empty()
        && name.len() <= 80
        && comment.len() <= 256
        && !name.chars().chain(comment.chars()).any(char::is_control)
}

fn addresses(value: &str) -> Result<(&'static str, Value)> {
    let mut family = None;
    let mut members = vec![];
    for item in value.split(',') {
        ensure(members.len() < 128, "Máximo 128 direcciones por objeto")?;
        let (addr, len) = item
            .trim()
            .split_once('/')
            .map_or((item.trim(), None), |(a, b)| (a, Some(b)));
        let ip: IpAddr = addr.parse().map_err(|_| "Dirección IP inválida. Ejemplo de equipo: 192.168.100.20; de red: 192.168.100.0/24")?;
        let (fam, bits) = if ip.is_ipv4() {
            ("ip", 32)
        } else {
            ("ip6", 128)
        };
        ensure(
            family.get_or_insert(fam) == &fam,
            "Separa IPv4 e IPv6 en objetos distintos",
        )?;
        members.push(if let Some(len) = len {
            let n: u32 = len
                .parse()
                .map_err(|_| "Prefijo CIDR inválido. Ejemplo: 192.168.100.0/24")?;
            ensure(n <= bits, "Prefijo CIDR inválido")?;
            let raw = match ip {
                IpAddr::V4(v) => u32::from(v) as u128,
                IpAddr::V6(v) => u128::from(v),
            };
            ensure(
                raw.trailing_zeros() >= bits - n,
                "La dirección de red contiene bits de host",
            )?;
            json!({"prefix":{"addr":ip,"len":n}})
        } else {
            json!(ip)
        });
    }
    Ok((
        family.ok_or("Dirección vacía")?,
        if members.len() == 1 {
            members.remove(0)
        } else {
            json!({"set":members})
        },
    ))
}

fn ports(value: &str) -> Result<Value> {
    let port = |s: &str| -> Result<u16> {
        let n = s.parse()?;
        ensure(n > 0, "Puerto inválido")?;
        Ok(n)
    };
    if let Some((a, b)) = value.split_once('-') {
        let (a, b) = (port(a)?, port(b)?);
        ensure(a < b, "Rango de puertos inválido")?;
        Ok(json!({"range":[a,b]}))
    } else {
        Ok(json!(port(value)?))
    }
}

fn compile_value(kind: &str, value: &str) -> Result<(&'static str, Value)> {
    ensure(value.len() <= 2048, "Valor demasiado grande")?;
    match kind {
        "address" => addresses(value),
        "tcp" => Ok(("tcp", ports(value)?)),
        "udp" => Ok(("udp", ports(value)?)),
        "tcp-udp" => Ok(("tcp-udp", ports(value)?)),
        "sctp" => Ok(("sctp", ports(value)?)),
        "dccp" => Ok(("dccp", ports(value)?)),
        "protocol" => {
            let number = match value {
                "icmp" => json!({"set":[1,58]}),
                "igmp" => json!(2),
                "esp" => json!(50),
                "ah" => json!(51),
                "gre" => json!(47),
                "ipip" => json!(4),
                _ => return Err("Protocolo desconocido".into()),
            };
            Ok(("protocol", number))
        }
        "icmpv6" if value == "neighbor-discovery" => {
            Ok(("icmpv6", json!({"set":[133,134,135,136]})))
        }
        _ => Err("Tipo de objeto desconocido".into()),
    }
}

// Resolve references once, including unused groups, so invalid drafts cannot be saved.
fn resolve_object(
    id: &str,
    objects: &HashMap<&str, &Object>,
    resolved: &mut HashMap<String, (&'static str, Value)>,
    visiting: &mut HashSet<String>,
) -> Result<(&'static str, Value)> {
    if let Some(value) = resolved.get(id) {
        return Ok(value.clone());
    }
    ensure(visiting.len() < 32, "Máximo 32 niveles de grupos")?;
    ensure(
        visiting.insert(id.into()),
        "Un grupo no puede contener ciclos",
    )?;
    let object = objects.get(id).ok_or("Miembro de grupo inexistente")?;
    let value = if matches!(object.kind.as_str(), "address-group" | "service-group") {
        ensure(
            object.value.is_empty(),
            "Un grupo usa miembros, no un valor manual",
        )?;
        ensure(
            object.members.len() <= 128,
            "Máximo 128 miembros por grupo",
        )?;
        let mut unique = HashSet::new();
        let mut family = None;
        let mut values = Vec::new();
        for member in &object.members {
            ensure(unique.insert(member), "Miembro de grupo duplicado")?;
            let (proto, value) = resolve_object(member, objects, resolved, visiting)?;
            if (object.kind == "address-group" && proto == "empty-address-group")
                || (object.kind == "service-group" && proto == "empty-service-group") { continue; }
            let entries = if object.kind == "address-group" {
                ensure(
                    matches!(proto, "ip" | "ip6" | "empty-address-group"),
                    "Un grupo IP solo admite direcciones y grupos IP",
                )?;
                ensure(
                    *family.get_or_insert(proto) == proto,
                    "Separa IPv4 e IPv6 en grupos distintos",
                )?;
                value
                    .get("set")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_else(|| vec![value])
            } else if proto == "service-group" {
                value["set"].as_array().unwrap().clone()
            } else {
                ensure(
                    matches!(proto, "tcp" | "udp" | "tcp-udp" | "sctp" | "dccp"),
                    "Un grupo de servicios solo admite servicios con puerto y grupos de servicios",
                )?;
                let protocols = if proto == "tcp-udp" {
                    vec!["tcp", "udp"]
                } else {
                    vec![proto]
                };
                protocols
                    .into_iter()
                    .map(|p| json!({"concat":[p,value]}))
                    .collect()
            };
            for entry in entries {
                if !values.contains(&entry) {
                    ensure(
                        values.len() < 4096,
                        "Grupo expandido demasiado grande (máximo 4096 elementos)",
                    )?;
                    values.push(entry);
                }
            }
        }
        (family.unwrap_or(if values.is_empty() { if object.kind == "address-group" { "empty-address-group" } else { "empty-service-group" } } else { "service-group" }), json!({"set":values}))
    } else {
        ensure(
            object.members.is_empty(),
            "Solo los grupos pueden tener miembros",
        )?;
        compile_value(&object.kind, &object.value)?
    };
    visiting.remove(id);
    resolved.insert(id.into(), value.clone());
    Ok(value)
}

fn matches(left: Value, right: Value) -> Value {
    json!({"match":{"op":"==","left":left,"right":right}})
}

pub fn delete_table(table: &str) -> Value {
    json!({"delete":{"table":{"family":"inet","name":table}}})
}

impl Policy {
    pub fn initial(web_ip: Option<IpAddr>, web_port: u16) -> Self {
        let mut policy = Self::default();
        for chain in ["input", "forward"] {
            policy.drop_by_default.push(chain.into());
            let mut replies = Rule::allow(
                &format!("return-{chain}"),
                "Conexiones establecidas y relacionadas",
                chain,
            );
            replies.ct = "established,related".into();
            policy.rules.push(replies);
            if chain != "forward" {
                let mut local = Rule::allow(&format!("loopback-{chain}"), "Loopback", chain);
                if chain == "input" {
                    local.input = "lo".into();
                } else {
                    local.output = "lo".into();
                }
                policy.rules.push(local);
                let mut nd = Rule::allow(
                    &format!("nd-{chain}"),
                    "Descubrimiento de vecinos IPv6",
                    chain,
                );
                nd.service = Operand::Inline {
                    kind: "icmpv6".into(),
                    value: "neighbor-discovery".into(),
                };
                policy.rules.push(nd);
            }
        }
        policy.rules.push(Rule::allow(
            "output-default-allow",
            "Output Default Rule",
            "output",
        ));
        policy.set_web_access(web_ip, web_port);
        let drop = Rule {
            id: "default-input-drop".into(),
            name: "Input Default Rule".into(),
            chain: "input".into(),
            action: "drop".into(),
            ..Rule::allow("default-input-drop", "Input Default Rule", "input")
        };
        let index = policy
            .rules
            .iter()
            .rposition(|r| r.chain == "input")
            .unwrap()
            + 1;
        policy.rules.insert(index, drop);
        policy
    }

    pub fn has_web_rule(&self) -> bool {
        self.rules.iter().any(|r| r.id == WEB_RULE)
    }

    pub fn set_web_access(&mut self, ip: Option<IpAddr>, port: u16) {
        let mut rule = Rule::allow(WEB_RULE, "RunFW Web Acces Rule", "input");
        if let Some(ip) = ip {
            rule.dst = Operand::Inline {
                kind: "address".into(),
                value: if ip.is_unspecified() {
                    format!("{ip}/0")
                } else {
                    ip.to_string()
                },
            };
        }
        rule.service = Operand::Inline {
            kind: "tcp".into(),
            value: port.to_string(),
        };
        rule.comment = "Acceso HTTPS de RunFW. El puerto se actualiza desde Ajustes.".into();
        self.rules.retain(|r| r.id != WEB_RULE);
        let last_input = self.rules.iter().rposition(|r| r.chain == "input");
        let index = last_input.map_or(0, |index| index + 1);
        self.rules.insert(index, rule);
        let default_drop = self.rules.iter().position(|r| r.id == "default-input-drop");
        if let Some(index) = default_drop {
            let rule = self.rules.remove(index);
            let last_input = self.rules.iter().rposition(|r| r.chain == "input").unwrap() + 1;
            self.rules.insert(last_input, rule);
        }
    }

    // The engine only accepts this typed model. No nft command comes from the client.
    pub fn compile(&self, table: &str, replace: bool) -> Result<Value> {
        ensure(
            self.rules.len() <= MAX_RULES && self.objects.len() <= 2000,
            "Demasiadas reglas u objetos",
        )?;
        ensure(
            self.drop_by_default.len() <= 5
                && self
                    .drop_by_default
                    .iter()
                    .all(|hook| matches!(hook.as_str(), "prerouting" | "input" | "forward" | "output" | "postrouting")),
            "Cadena base inválida",
        )?;
        let mut ids = HashSet::new();
        let mut names = HashSet::new();
        let mut definitions = HashMap::new();
        for o in &self.objects {
            ensure(
                valid_id(&o.id) && ids.insert(&o.id),
                "Identificador de objeto inválido o duplicado",
            )?;
            ensure(
                valid_text(&o.name, &o.comment),
                "Escribe un nombre de objeto (máximo 80 caracteres) y un comentario de hasta 256 caracteres",
            )?;
            ensure(
                names.insert(o.name.to_lowercase()),
                "Ya existe un objeto con ese nombre. Escribe otro nombre",
            )?;
            let mut tags = HashSet::new();
            ensure(
                o.tags.len() <= 32 && o.tags.iter().all(|tag| {
                    !tag.is_empty()
                        && tag.trim() == tag
                        && tag.chars().count() <= 40
                        && !tag.chars().any(|c| c.is_control() || c == ',')
                        && tags.insert(tag.to_lowercase())
                }),
                "Tags inválidas: máximo 32 por objeto, de 1 a 40 caracteres, sin comas, controles ni duplicados",
            )?;
            ensure(
                matches!(
                    o.icon.as_str(),
                    "" | "monitor" | "network" | "service" | "objects" | "shield" | "laptop" | "mobile" | "printer" | "router" | "wifi" | "camera" | "database" | "cloud"
                ),
                "Icono de objeto desconocido",
            )?;
            ensure(
                matches!(
                    o.color.as_str(),
                    "" | "blue" | "green" | "amber" | "red" | "purple" | "cyan" | "teal" | "lime" | "orange" | "pink" | "indigo" | "slate"
                ),
                "Color de objeto desconocido",
            )?;
            definitions.insert(o.id.as_str(), o);
        }
        let mut objects = HashMap::new();
        for o in &self.objects {
            resolve_object(&o.id, &definitions, &mut objects, &mut HashSet::new())?;
        }
        let mut commands = vec![];
        if replace {
            commands.push(delete_table(table));
        }
        commands.push(json!({"create":{"table":{"family":"inet","name":table}}}));
        for (name, hook, ty, prio) in [
            ("input", "input", "filter", 0),
            ("forward", "forward", "filter", 0),
            ("output", "output", "filter", 0),
            ("prerouting", "prerouting", "nat", -100),
            ("input_nat", "input", "nat", 100),
            ("output_nat", "output", "nat", -100),
            ("postrouting", "postrouting", "nat", 100),
            ("prerouting_filter", "prerouting", "filter", 0),
            ("postrouting_filter", "postrouting", "filter", 0),
        ] {
            let policy = if ty == "filter" && self.drop_by_default.iter().any(|c| c == hook) {
                "drop"
            } else {
                "accept"
            };
            commands.push(json!({"add":{"chain":{"family":"inet","table":table,"name":name,"type":ty,"hook":hook,"prio":prio,"policy":policy}}}));
        }
        let mut size = 0;
        for r in &self.rules {
            ensure(
                valid_id(&r.id) && ids.insert(&r.id) && valid_text(&r.name, &r.comment),
                "Regla inválida o duplicada",
            )?;
            let mut expr = vec![];
            let mut family = None;
            let mut has_transport_protocol = !r.tcp_flags.is_empty();
            let hook = r.chain.as_str();
            match r.family.as_str() {
                "" => {}
                "ip" | "ip6" => {
                    let (protocol, name) = if r.family == "ip" {
                        ("ip", "ipv4")
                    } else {
                        ("ip6", "ipv6")
                    };
                    family = Some(protocol);
                    expr.push(matches(json!({"meta":{"key":"nfproto"}}), json!(name)));
                }
                _ => return Err("Familia IP desconocida".into()),
            }
            if !r.ct.is_empty() {
                let selected: Vec<_> = r.ct.split(',').collect();
                ensure(
                    !selected.is_empty()
                        && selected.iter().all(|state| matches!(*state, "new" | "invalid" | "established" | "related" | "untracked"))
                        && selected.iter().enumerate().all(|(i, state)| !selected[..i].contains(state)),
                    "Estado de conexión inválido",
                )?;
                let states = if selected.len() == 1 {
                    json!(selected[0])
                } else {
                    json!({"set":selected})
                };
                expr.push(matches(json!({"ct":{"key":"state"}}), states));
            }
            ensure(
                r.negate.len() <= 3
                    && r.negate
                        .iter()
                        .all(|f| matches!(f.as_str(), "saddr" | "daddr" | "dport")),
                "Negación inválida",
            )?;
            for (field, iface) in [("iifname", &r.input), ("oifname", &r.output)] {
                if iface.is_empty() {
                    continue;
                }
                let names: Vec<_> = iface.split(',').collect();
                ensure(
                    names.len() <= 128 && names.iter().enumerate().all(|(i, name)|
                        !name.is_empty() && name.len() < 16
                        && name.bytes().all(|c| c.is_ascii_alphanumeric() || b"_.-".contains(&c))
                        && !names[..i].contains(name)),
                    "Interfaz inválida",
                )?;
                ensure(
                    if field == "iifname" {
                        !matches!(hook, "output" | "postrouting")
                    } else {
                        !matches!(hook, "input" | "prerouting")
                    },
                    "Interfaz incompatible con la cadena",
                )?;
                expr.push(matches(json!({"meta":{"key":field}}), if names.len() == 1 { json!(names[0]) } else { json!({"set": names}) }));
            }
            for (field, operand) in [("saddr", &r.src), ("daddr", &r.dst), ("dport", &r.service)] {
                let negate = r.negate.iter().any(|n| n == field);
                let inline;
                let (proto, value) = match operand {
                    Operand::Reference(id) if id.is_empty() => {
                        ensure(!negate, "No se puede negar Any")?;
                        continue;
                    }
                    Operand::Reference(id) => objects.get(id).ok_or("Objeto en uso inexistente")?,
                    Operand::Multiple(items) => {
                        ensure(field != "dport" && !items.is_empty() && items.len() <= 128, "Selecciona entre 1 y 128 objetos de origen o destino")?;
                        let mut selected_family = None;
                        let mut values = vec![];
                        for item in items {
                            let (proto, value) = match item {
                                Operand::Reference(id) => objects.get(id).cloned().ok_or("Objeto inexistente")?,
                                Operand::Inline { kind, value } => compile_value(kind, value)?,
                                _ => return Err("Selección anidada inválida".into()),
                            };
                            ensure(matches!(proto, "ip" | "ip6"), "Selecciona direcciones o grupos IP con miembros")?;
                            ensure(*selected_family.get_or_insert(proto) == proto, "Separa IPv4 e IPv6 en reglas distintas")?;
                            let entries = value.get("set").and_then(Value::as_array).cloned().unwrap_or_else(|| vec![value]);
                            for entry in entries {
                                if !values.contains(&entry) { values.push(entry); }
                                ensure(values.len() <= 4096, "Selección demasiado grande")?;
                            }
                        }
                        inline = (selected_family.unwrap(), json!({"set":values}));
                        &inline
                    }
                    Operand::Inline { kind, value } => {
                        inline = compile_value(kind, value).map_err(|error| {
                            let label = match field {
                                "saddr" => "Origen",
                                "daddr" => "Destino",
                                _ => "Servicio",
                            };
                            format!("{label}: {error}")
                        })?;
                        &inline
                    }
                };
                if matches!(*proto, "empty-address-group" | "empty-service-group") {
                    return Err("El grupo usado en una regla está vacío. Añade miembros antes de usarlo".into());
                }
                ensure(
                    matches!(*proto, "tcp" | "udp" | "tcp-udp" | "sctp" | "dccp" | "protocol" | "icmpv6" | "service-group") == (field == "dport"),
                    "Tipo de objeto incompatible",
                )?;
                if field != "dport" {
                    ensure(
                        *family.get_or_insert(*proto) == *proto,
                        "Familias IP incompatibles",
                    )?;
                }
                if field == "dport" && !r.tcp_flags.is_empty() {
                    ensure(
                        *proto == "tcp" || (*proto == "service-group"
                            && value["set"].as_array().unwrap().iter().all(|entry| entry["concat"][0] == "tcp")),
                        "Flags requiere un servicio exclusivamente TCP",
                    )?;
                }
                let op = if negate { "!=" } else { "==" };
                has_transport_protocol |= matches!(*proto, "tcp" | "udp" | "sctp" | "dccp");
                if *proto == "protocol" {
                    ensure(!negate, "No se puede negar un protocolo sin puerto")?;
                    expr.push(matches(json!({"meta":{"key":"l4proto"}}), value.clone()));
                    continue;
                }
                if *proto == "service-group" {
                    let mut protocols = vec![];
                    for entry in value["set"].as_array().unwrap() {
                        let protocol = entry["concat"][0].clone();
                        if !protocols.contains(&protocol) {
                            protocols.push(protocol);
                        }
                    }
                    has_transport_protocol |= protocols.len() == 1;
                    let protocols = if protocols.len() == 1 {
                        protocols.remove(0)
                    } else {
                        json!({"set":protocols})
                    };
                    // Guard the transport header access, also for negated groups.
                    expr.push(matches(
                        json!({"meta":{"key":"l4proto"}}),
                        protocols,
                    ));
                    expr.push(json!({"match":{"op":op,"left":{"concat":[
                        {"meta":{"key":"l4proto"}},
                        {"payload":{"base":"th","offset":16,"len":16}}
                    ]},"right":value}}));
                    continue;
                }
                if *proto == "tcp-udp" {
                    expr.push(matches(
                        json!({"meta":{"key":"l4proto"}}),
                        json!({"set":["tcp","udp"]}),
                    ));
                    expr.push(json!({"match":{"op":op,"left":{"payload":{"base":"th","offset":16,"len":16}},"right":value}}));
                    continue;
                }
                let field = if *proto == "icmpv6" {
                    ensure(family != Some("ip"), "Familias IP incompatibles")?;
                    family = Some("ip6");
                    "type"
                } else {
                    field
                };
                expr.push(json!({"match":{"op":op,"left":{"payload":{"protocol":proto,"field":field}},"right":value}}));
            }
            if !r.tcp_flags.is_empty() {
                let mut unique = HashSet::new();
                ensure(
                    r.tcp_flags.len() <= 8 && r.tcp_flags.iter().all(|flag|
                        matches!(flag.as_str(), "fin" | "syn" | "rst" | "psh" | "ack" | "urg" | "ece" | "cwr")
                            && unique.insert(flag)),
                    "Flags TCP inválidas o duplicadas",
                )?;
                // A scalar bitmask compares the complete combination, not a set of alternatives.
                let bits = r.tcp_flags.iter().fold(0u8, |bits, flag| bits | match flag.as_str() {
                    "fin" => 1, "syn" => 2, "rst" => 4, "psh" => 8,
                    "ack" => 16, "urg" => 32, "ece" => 64, "cwr" => 128, _ => unreachable!(),
                });
                expr.push(matches(json!({"meta":{"key":"l4proto"}}), json!("tcp")));
                expr.push(matches(json!({"payload":{"protocol":"tcp","field":"flags"}}), json!(bits)));
            }
            if r.counter { expr.push(json!({"counter":null})); }
            if r.log {
                // Limit only the logging side effect. Never let a burst bypass a drop.
                let mut logging = expr[..expr.len() - usize::from(r.counter)].to_vec();
                logging.push(json!({"limit":{"rate":10,"per":"second","burst":20}}));
                logging.push(json!({"log":{"prefix":format!("RunFW:{}:{} ",r.id,r.action)}}));
                if r.enabled {
                    commands.push(rule(table, r, logging));
                }
            }
            let act = r.action.as_str();
            let verdict = match (hook, act) {
                ("input" | "forward" | "output", "accept" | "drop" | "reject")
                | ("prerouting" | "postrouting", "accept" | "drop")
                | ("postrouting", "masquerade") => {
                    ensure(r.target.is_empty(), "Destino NAT innecesario")?;
                    json!({(act):null})
                }
                ("prerouting" | "output", "dnat") | ("input" | "postrouting", "snat") => {
                    let addr: IpAddr = r.target.parse()?;
                    let fam = if addr.is_ipv4() { "ip" } else { "ip6" };
                    ensure(
                        family == Some(fam),
                        "NAT requiere un origen o destino de la misma familia IP",
                    )?;
                    json!({(act):{"addr":addr,"family":fam}})
                }
                ("prerouting" | "output", "redirect") => {
                    if r.target.is_empty() {
                        json!({"redirect":null})
                    } else {
                        let port = ports(&r.target).map_err(|_| "Puerto local inválido")?;
                        ensure(
                            has_transport_protocol,
                            "Redirect con puerto local requiere un único protocolo de transporte",
                        )?;
                        json!({"redirect":{"port":port}})
                    }
                }
                _ => return Err("Acción incompatible con la cadena".into()),
            };
            expr.push(verdict);
            if r.enabled {
                let cmd = rule(table, r, expr);
                size += cmd.to_string().len();
                ensure(size <= MAX_RULE_BYTES, "Política generada demasiado grande")?;
                commands.push(cmd);
            }
        }
        Ok(json!({"nftables":commands}))
    }
}

impl Rule {
    fn allow(id: &str, name: &str, chain: &str) -> Self {
        Self {
            id: id.into(),
            name: name.into(),
            chain: chain.into(),
            family: String::new(),
            src: Operand::Reference(String::new()),
            dst: Operand::Reference(String::new()),
            service: Operand::Reference(String::new()),
            input: String::new(),
            output: String::new(),
            action: "accept".into(),
            target: String::new(),
            ct: String::new(),
            tcp_flags: vec![],
            negate: vec![],
            enabled: true,
            log: false,
            counter: true,
            comment: String::new(),
        }
    }
}

fn rule(table: &str, r: &Rule, expr: Vec<Value>) -> Value {
    // Keep existing NAT chain names; filtering must run for every packet.
    let chain = match (r.chain.as_str(), r.action.as_str()) {
        ("prerouting", "accept" | "drop") => "prerouting_filter",
        ("postrouting", "accept" | "drop") => "postrouting_filter",
        ("input", "snat") => "input_nat",
        ("output", "dnat" | "redirect") => "output_nat",
        _ => &r.chain,
    };
    json!({"add":{"rule":{"family":"inet","table":table,"chain":chain,"expr":expr,"comment":format!("runfw-{}",r.id)}}})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nat_actions_compile_only_on_compatible_hooks() {
        let cases = [
            ("dnat", "192.0.2.10", &[
                ("prerouting", "prerouting", -100),
                ("output", "output_nat", -100),
            ][..], json!({"addr":"192.0.2.10","family":"ip"})),
            ("snat", "192.0.2.10", &[
                ("input", "input_nat", 100),
                ("postrouting", "postrouting", 100),
            ][..], json!({"addr":"192.0.2.10","family":"ip"})),
            ("masquerade", "", &[("postrouting", "postrouting", 100)][..], Value::Null),
            ("redirect", "8080", &[
                ("prerouting", "prerouting", -100),
                ("output", "output_nat", -100),
            ][..], json!({"port":8080})),
        ];
        let mut policy = Policy::default();
        for (action, target, compatible, expected) in cases {
            for hook in ["prerouting", "input", "forward", "output", "postrouting"] {
                let mut rule = Rule::allow("translation", "Traducción", hook);
                rule.family = "ip".into();
                rule.service = Operand::Inline { kind: "tcp".into(), value: "80".into() };
                rule.action = action.into();
                rule.target = target.into();
                rule.log = true;
                policy.rules = vec![rule];
                let compiled = policy.compile(DEFAULT_TABLE, false);
                let Some((_, name, priority)) = compatible.iter().find(|(valid, _, _)| *valid == hook) else {
                    assert!(compiled.is_err(), "{action} en {hook}");
                    continue;
                };
                let compiled = compiled.unwrap();
                let rows = compiled["nftables"].as_array().unwrap();
                let chain = rows.iter().map(|row| &row["add"]["chain"])
                    .find(|chain| chain["name"] == *name).unwrap();
                assert_eq!(chain["type"], "nat");
                assert_eq!(chain["hook"], hook);
                assert_eq!(chain["prio"], *priority);
                let rules: Vec<_> = rows.iter().filter_map(|row| row["add"].get("rule")).collect();
                assert_eq!(rules.len(), 2);
                assert!(rules.iter().all(|rule| rule["chain"] == *name));
                assert_eq!(rules[1]["expr"].as_array().unwrap().last().unwrap(), &json!({(action):expected}));
            }
        }
    }

    #[test]
    fn redirect_validates_optional_local_port() {
        let mut policy = Policy::default();
        let mut rule = Rule::allow("local", "Redirección local", "output");
        rule.action = "redirect".into();
        policy.rules.push(rule);

        let verdict = |policy: &Policy| {
            let compiled = policy.compile(DEFAULT_TABLE, false).unwrap();
            compiled["nftables"].as_array().unwrap().last().unwrap()["add"]["rule"]["expr"]
                .as_array().unwrap().last().unwrap().clone()
        };
        assert_eq!(verdict(&policy), json!({"redirect":null}));
        policy.rules[0].target = "8080".into();
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        policy.rules[0].service = Operand::Inline { kind: "udp".into(), value: "53".into() };
        for port in ["0", "65536", "127.0.0.1", "8081-8080"] {
            policy.rules[0].target = port.into();
            assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        }
        policy.rules[0].target = "8080-8081".into();
        assert_eq!(verdict(&policy), json!({"redirect":{"port":{"range":[8080,8081]}}}));
    }

    #[test]
    fn routing_filters_are_separate_from_nat_and_validate_hooks() {
        let mut policy = Policy::default();
        policy.drop_by_default = ["prerouting", "input", "forward", "output", "postrouting"].map(String::from).to_vec();
        for (hook, action) in [("prerouting", "accept"), ("postrouting", "drop"), ("postrouting", "masquerade")] {
            let mut r = Rule::allow(&format!("{hook}-{action}"), "Routing", hook);
            r.action = action.into();
            r.log = true;
            r.ct = "established,related".into();
            policy.rules.push(r);
        }
        let restored: Policy = serde_json::from_value(serde_json::to_value(&policy).unwrap()).unwrap();
        assert_eq!(restored, policy);
        let compiled = restored.compile(DEFAULT_TABLE, false).unwrap();
        let rows = compiled["nftables"].as_array().unwrap();
        for (name, hook, ty, priority, verdict) in [
            ("prerouting_filter", "prerouting", "filter", 0, "drop"),
            ("postrouting_filter", "postrouting", "filter", 0, "drop"),
            ("prerouting", "prerouting", "nat", -100, "accept"),
            ("postrouting", "postrouting", "nat", 100, "accept"),
        ] {
            let chain = &rows.iter().find(|row| row["add"]["chain"]["name"] == name).unwrap()["add"]["chain"];
            assert_eq!(chain["hook"], hook);
            assert_eq!(chain["type"], ty);
            assert_eq!(chain["prio"], priority);
            assert_eq!(chain["policy"], verdict);
        }
        for (id, chain) in [("prerouting-accept", "prerouting_filter"), ("postrouting-drop", "postrouting_filter"), ("postrouting-masquerade", "postrouting")] {
            let rules: Vec<_> = rows.iter().filter(|row| row["add"]["rule"]["comment"] == format!("runfw-{id}")).collect();
            assert_eq!(rules.len(), 2); // Logging and verdict share the destination chain.
            assert!(rules.iter().all(|row| row["add"]["rule"]["chain"] == chain));
        }
        for index in [0, 1] {
            policy.rules[index].action = "reject".into();
            assert!(policy.compile(DEFAULT_TABLE, false).is_err());
            policy.rules[index].action = "drop".into();
            let field = if index == 0 { &mut policy.rules[index].output } else { &mut policy.rules[index].input };
            *field = "eth0".into();
            assert!(policy.compile(DEFAULT_TABLE, false).is_err());
            policy.rules[index].input.clear();
            policy.rules[index].output.clear();
        }
        policy.rules[0].target = "192.0.2.1".into();
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        policy.rules[0].target.clear();
        policy.drop_by_default = vec!["unknown".into()];
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
    }

    #[test]
    fn objects() {
        assert!(addresses("192.0.2.0/24, 10.1.1.1").is_ok());
        assert!(addresses("10.0.0.1/24").is_err());
        assert!(addresses("::/0").is_ok());
        assert!(addresses("::1,10.0.0.1").is_err());
        assert!(ports("80-443").is_ok());
        assert!(ports("44-22").is_err());
        assert!(ports("65536").is_err());
    }
    #[test]
    fn object_appearance_round_trips_without_changing_policy() {
        let legacy = json!({"objects":[{
            "id":"a", "kind":"address", "name":"Equipo", "value":"192.168.100.20", "comment":""
        }], "rules":[]});
        let original: Policy = serde_json::from_value(legacy.clone()).unwrap();
        assert_eq!(serde_json::to_value(&original).unwrap(), legacy);

        let mut customized = legacy;
        customized["objects"][0]["icon"] = json!("router");
        customized["objects"][0]["color"] = json!("cyan");
        customized["objects"][0]["tags"] = json!(["producción", "oficina central"]);
        let policy: Policy = serde_json::from_value(customized.clone()).unwrap();
        assert_eq!(serde_json::to_value(&policy).unwrap(), customized);
        assert_eq!(
            policy.compile(DEFAULT_TABLE, false).unwrap(),
            original.compile(DEFAULT_TABLE, false).unwrap()
        );
    }
    #[test]
    fn object_tags_are_validated() {
        let mut data = json!({"objects":[{
            "id":"a", "kind":"address", "name":"Equipo", "value":"192.0.2.10", "comment":""
        }], "rules":[]});
        for tags in [json!([]), json!(["Producción", "oficina central", "防火墙"]), json!(["á".repeat(40)]),
            json!((0..32).map(|i| format!("tag-{i}")).collect::<Vec<_>>())] {
            data["objects"][0]["tags"] = tags;
            let policy: Policy = serde_json::from_value(data.clone()).unwrap();
            assert!(policy.compile(DEFAULT_TABLE, false).is_ok());
        }
        for tags in [json!([""]), json!([" "]), json!([" oficina"]), json!(["oficina "]),
            json!(["oficina,red"]), json!(["a\nb"]), json!(["a\u{7f}b"]), json!(["a\u{85}b"]),
            json!(["Producción", "producción"]), json!(["á".repeat(41)]),
            json!((0..33).map(|i| format!("tag-{i}")).collect::<Vec<_>>())] {
            data["objects"][0]["tags"] = tags.clone();
            let policy: Policy = serde_json::from_value(data.clone()).unwrap();
            assert!(policy.compile(DEFAULT_TABLE, false).is_err(), "Accepted {tags}");
        }
        for tags in [json!("oficina"), json!([42]), json!(null)] {
            data["objects"][0]["tags"] = tags;
            assert!(serde_json::from_value::<Policy>(data.clone()).is_err());
        }
    }
    fn grouped_policy() -> Policy {
        serde_json::from_value(json!({"objects":[
            {"id":"hosts","name":"Equipos","kind":"address","value":"192.0.2.10,192.0.2.11","comment":""},
            {"id":"network","name":"Red","kind":"address","value":"198.51.100.0/24","comment":""},
            {"id":"nested","name":"Subgrupo","kind":"address-group","members":["hosts"],"comment":""},
            {"id":"sources","name":"Origenes","kind":"address-group","members":["nested","network","hosts"],"comment":""},
            {"id":"web","name":"Web","kind":"tcp","value":"443","comment":""},
            {"id":"dns","name":"DNS","kind":"tcp-udp","value":"53","comment":""},
            {"id":"ports","name":"Rango","kind":"udp","value":"8000-8080","comment":""},
            {"id":"web-group","name":"Grupo web","kind":"service-group","members":["web"],"comment":""},
            {"id":"services","name":"Servicios","kind":"service-group","members":["web-group","dns","ports","web"],"comment":""}
        ],"rules":[{
            "id":"allow","name":"Permitir grupos","chain":"forward","src":"sources","dst":"",
            "service":"services","input":"","output":"","action":"accept","target":"",
            "log":false,"enabled":true,"comment":""
        }]})).unwrap()
    }

    #[test]
    fn nested_groups_compile_and_follow_member_changes() {
        let mut policy = grouped_policy();
        let compiled = policy.compile(DEFAULT_TABLE, false).unwrap();
        let expr = compiled["nftables"][8]["add"]["rule"]["expr"]
            .as_array()
            .unwrap();
        assert_eq!(
            expr[0]["match"]["right"],
            json!({"set":[
                "192.0.2.10", "192.0.2.11", {"prefix":{"addr":"198.51.100.0","len":24}}
            ]})
        );
        assert_eq!(
            expr[2]["match"]["right"],
            json!({"set":[
                {"concat":["tcp",443]}, {"concat":["tcp",53]},
                {"concat":["udp",53]}, {"concat":["udp",{"range":[8000,8080]}]}
            ]})
        );
        assert_eq!(
            expr[2]["match"]["left"]["concat"][0],
            json!({"meta":{"key":"l4proto"}})
        );
        policy.objects[0].value = "203.0.113.10".into();
        policy.rules[0].negate = vec!["saddr".into(), "dport".into()];
        let changed = policy.compile(DEFAULT_TABLE, false).unwrap();
        let expr = &changed["nftables"][8]["add"]["rule"]["expr"];
        assert_eq!(expr[0]["match"]["right"]["set"][0], "203.0.113.10");
        assert_eq!(expr[0]["match"]["op"], "!=");
        assert_eq!(expr[2]["match"]["op"], "!=");
        assert_eq!(expr[1]["match"]["right"], json!({"set":["tcp","udp"]}));
        let saved = serde_json::to_value(&policy).unwrap();
        assert_eq!(
            saved["objects"][3]["members"],
            json!(["nested", "network", "hosts"])
        );
        let restored: Policy = serde_json::from_value(saved).unwrap();
        assert_eq!(restored.compile(DEFAULT_TABLE, false).unwrap(), changed);
    }

    #[test]
    fn empty_groups_can_be_saved_before_objects() {
        let mut policy: Policy = serde_json::from_value(json!({"objects":[
            {"id":"g","name":"Grupo","kind":"address-group","members":[],"comment":""},
            {"id":"s","name":"Servicios","kind":"service-group","members":[],"comment":""}
        ],"rules":[]})).unwrap();
        assert!(policy.compile(DEFAULT_TABLE, false).is_ok());
        let mut rule = Rule::allow("r", "Regla", "input");
        rule.src = Operand::Reference("g".into());
        policy.rules.push(rule);
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
    }

    #[test]
    fn multiple_addresses_and_groups_are_unioned() {
        let mut policy = grouped_policy();
        policy.rules[0].src = Operand::Multiple(vec![Operand::Reference("hosts".into()), Operand::Reference("sources".into())]);
        policy.rules[0].dst = Operand::Multiple(vec![Operand::Reference("network".into()), Operand::Inline {kind:"address".into(),value:"203.0.113.1".into()}]);
        let saved = serde_json::to_value(&policy).unwrap();
        let restored: Policy = serde_json::from_value(saved).unwrap();
        let compiled = restored.compile(DEFAULT_TABLE, false).unwrap();
        assert_eq!(compiled["nftables"][8]["add"]["rule"]["expr"][0]["match"]["right"]["set"].as_array().unwrap().len(),3);
        policy.rules[0].src = Operand::Multiple(vec![Operand::Reference("web".into())]);
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
    }

    #[test]
    fn invalid_groups_are_rejected_even_when_unused() {
        let original = grouped_policy();
        for members in [
            vec!["gone"],
            vec!["sources"],
            vec!["nested", "nested"],
            vec!["web"],
            vec!["hosts"; 129],
        ] {
            let mut policy = original.clone();
            policy.rules.clear();
            policy.objects[3].members = members.into_iter().map(String::from).collect();
            assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        }
        let mut policy = original.clone();
        policy.objects[2].members = vec!["sources".into()];
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        let mut policy = original.clone();
        policy.objects[1].value = "2001:db8::/32".into();
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        let mut policy = original.clone();
        policy.objects[8].members = vec!["hosts".into()];
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        let mut policy = original.clone();
        policy.objects[3].value = "192.0.2.1".into();
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        let mut policy = original.clone();
        policy.objects[0].members = vec!["network".into()];
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        let mut policy = original.clone();
        policy.rules[0].dst = Operand::Reference("services".into());
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        let mut policy = original;
        policy.objects.remove(0);
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
    }

    #[tokio::test]
    #[ignore = "only via groups_in_new_namespace"]
    async fn isolated_groups() {
        let parent = std::env::var_os("RUNFW_PARENT_NS").unwrap();
        assert_ne!(
            std::fs::read_link("/proc/self/ns/net").unwrap().as_os_str(),
            parent
        );
        let mut policy = grouped_policy();
        // Exercise TCP flags against nft's JSON parser and the kernel in the same isolated namespace.
        let mut flags = Rule::allow("flags", "Flags TCP", "input");
        flags.tcp_flags = vec!["syn".into(), "ack".into()];
        flags.log = true;
        policy.rules.push(flags);
        // Validate and install positive and negated groups in a private network namespace.
        for replace in [false, true] {
            if replace {
                policy.rules[0].negate = vec!["saddr".into(), "dport".into()];
            }
            let compiled = serde_json::to_vec(&policy.compile(DEFAULT_TABLE, replace).unwrap()).unwrap();
            for args in [vec!["-j", "-c", "-f", "-"], vec!["-j", "-f", "-"]] {
                use tokio::io::AsyncWriteExt;
                let mut child = tokio::process::Command::new("nft")
                    .args(args)
                    .stdin(std::process::Stdio::piped())
                    .stderr(std::process::Stdio::piped())
                    .spawn()
                    .unwrap();
                child
                    .stdin
                    .take()
                    .unwrap()
                    .write_all(&compiled)
                    .await
                    .unwrap();
                let output = child.wait_with_output().await.unwrap();
                assert!(
                    output.status.success(),
                    "{}",
                    String::from_utf8_lossy(&output.stderr)
                );
            }
        }
    }

    #[test]
    #[ignore = "requires unprivileged user and network namespaces"]
    fn groups_in_new_namespace() {
        let parent = std::fs::read_link("/proc/self/ns/net").unwrap();
        let status = std::process::Command::new("unshare")
            .args(["--user", "--map-root-user", "--net"])
            .arg(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "policy::tests::isolated_groups",
                "--ignored",
                "--nocapture",
            ])
            .env("RUNFW_PARENT_NS", parent)
            .status()
            .unwrap();
        assert!(status.success());
    }

    #[test]
    fn inline_values_compile_like_referenced_objects() {
        let mut data = json!({
            "objects":[
                {"id":"source", "kind":"address", "name":"Red", "value":"192.0.2.0/24", "comment":""},
                {"id":"target", "kind":"address", "name":"Equipo", "value":"192.0.2.10", "comment":""},
                {"id":"service", "kind":"udp", "name":"Puertos", "value":"5000-5010", "comment":""}
            ],
            "rules":[{
                "id":"a", "name":"Prueba", "chain":"prerouting",
                "src":"source", "dst":"target", "service":"service",
                "input":"", "output":"", "action":"dnat", "target":"192.0.2.50",
                "enabled":true, "log":false, "counter":true, "comment":"", "negate":["dport"]
            }]
        });
        let referenced: Policy = serde_json::from_value(data.clone()).unwrap();
        data["rules"][0]["dst"] = json!({"kind":"address", "value":"192.0.2.10"});
        data["rules"][0]["service"] = json!({"kind":"udp", "value":"5000-5010"});
        data["objects"].as_array_mut().unwrap().truncate(1);
        let inline: Policy = serde_json::from_value(data.clone()).unwrap();
        assert_eq!(serde_json::to_value(&inline).unwrap(), data);
        assert_eq!(
            inline.compile(DEFAULT_TABLE, false).unwrap(),
            referenced.compile(DEFAULT_TABLE, false).unwrap()
        );

        data["rules"][0]["dst"]["value"] = json!("::1");
        let incompatible: Policy = serde_json::from_value(data.clone()).unwrap();
        assert!(incompatible.compile(DEFAULT_TABLE, false).is_err());
        data["rules"][0]["dst"]["value"] = json!("192.0.2.10");
        data["rules"][0]["service"]["value"] = json!("5010-5000");
        let invalid: Policy = serde_json::from_value(data).unwrap();
        assert!(invalid.compile(DEFAULT_TABLE, false).is_err());
    }
    #[test]
    fn tcp_flags_are_exact_validated_and_persisted() {
        let mut policy = Policy::default();
        let mut rule = Rule::allow("flags", "Flags TCP", "input");
        rule.tcp_flags = vec!["syn".into(), "ack".into()];
        rule.log = true;
        policy.rules.push(rule);
        let restored: Policy = serde_json::from_value(serde_json::to_value(&policy).unwrap()).unwrap();
        assert_eq!(restored, policy);
        let compiled = policy.compile(DEFAULT_TABLE, false).unwrap();
        // Both the logging and verdict rules must carry the same TCP and flags constraints.
        for index in [8, 9] {
            let expr = compiled["nftables"][index]["add"]["rule"]["expr"].as_array().unwrap();
            assert_eq!(expr[0], matches(json!({"meta":{"key":"l4proto"}}), json!("tcp")));
            assert_eq!(expr[1], matches(json!({"payload":{"protocol":"tcp","field":"flags"}}), json!(18)));
        }
        policy.rules[0].tcp_flags = ["fin", "syn", "rst", "psh", "ack", "urg", "ece", "cwr"].map(String::from).to_vec();
        assert_eq!(policy.compile(DEFAULT_TABLE, false).unwrap()["nftables"][8]["add"]["rule"]["expr"][1]["match"]["right"], 255);
        for flags in [vec!["syn", "syn"], vec!["unknown"], vec!["SYN"]] {
            policy.rules[0].tcp_flags = flags.into_iter().map(String::from).collect();
            assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        }
        policy.rules[0].tcp_flags.clear();
        assert!(serde_json::to_value(&policy).unwrap()["rules"][0].get("tcp_flags").is_none());
    }

    #[test]
    fn tcp_flags_require_exclusively_tcp_services() {
        let mut policy = grouped_policy();
        policy.rules[0].tcp_flags = vec!["syn".into()];
        assert!(policy.compile(DEFAULT_TABLE, false).is_err()); // Mixed service group.
        policy.rules[0].service = Operand::Reference("web-group".into());
        assert!(policy.compile(DEFAULT_TABLE, false).is_ok()); // Nested TCP group.
        policy.rules[0].service = Operand::Reference("web".into());
        assert!(policy.compile(DEFAULT_TABLE, false).is_ok());
        for kind in ["tcp", "udp", "tcp-udp", "sctp", "dccp"] {
            policy.rules[0].service = Operand::Inline { kind: kind.into(), value: "443".into() };
            assert_eq!(policy.compile(DEFAULT_TABLE, false).is_ok(), kind == "tcp");
        }
        policy.rules[0].service = Operand::Inline { kind: "protocol".into(), value: "icmp".into() };
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        policy.rules[0].enabled = false;
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
    }

    #[test]
    fn tcp_udp_port_compiles_to_one_rule() {
        let mut policy = Policy::default();
        let mut combined = Rule::allow("dns", "DNS", "input");
        combined.service = Operand::Inline {
            kind: "tcp-udp".into(),
            value: "53".into(),
        };
        policy.rules.push(combined);

        let compiled = policy.compile(DEFAULT_TABLE, false).unwrap();
        let rules: Vec<_> = compiled["nftables"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|command| command["add"].get("rule"))
            .collect();
        assert_eq!(rules.len(), 1);
        let expr = rules[0]["expr"].as_array().unwrap();
        assert!(expr.contains(&matches(
            json!({"meta":{"key":"l4proto"}}),
            json!({"set":["tcp","udp"]}),
        )));
        assert!(expr.contains(&matches(
            json!({"payload":{"base":"th","offset":16,"len":16}}),
            json!(53),
        )));

        policy.rules[0].negate.push("dport".into());
        let negated = policy.compile(DEFAULT_TABLE, false).unwrap();
        let expr = negated["nftables"][8]["add"]["rule"]["expr"]
            .as_array()
            .unwrap();
        assert!(expr.contains(&json!({"match":{"op":"!=","left":{"payload":{"base":"th","offset":16,"len":16}},"right":53}})));
        assert!(expr.contains(&matches(
            json!({"meta":{"key":"l4proto"}}),
            json!({"set":["tcp","udp"]}),
        )));
    }
    #[test]
    fn protocols_without_ports_and_sctp_ports() {
        let mut policy = Policy::default();
        let mut icmp = Rule::allow("icmp", "ICMP", "input");
        icmp.service = Operand::Inline { kind: "protocol".into(), value: "icmp".into() };
        policy.rules.push(icmp);
        let mut sctp = Rule::allow("sctp", "SCTP", "input");
        sctp.service = Operand::Inline { kind: "sctp".into(), value: "5000-5010".into() };
        policy.rules.push(sctp);

        let compiled = policy.compile(DEFAULT_TABLE, false).unwrap();
        let rules: Vec<_> = compiled["nftables"].as_array().unwrap().iter()
            .filter_map(|command| command["add"].get("rule")).collect();
        assert_eq!(rules.len(), 2);
        assert!(rules[0]["expr"].as_array().unwrap().contains(&matches(
            json!({"meta":{"key":"l4proto"}}), json!({"set":[1,58]}),
        )));
        assert!(rules[1]["expr"].as_array().unwrap().contains(&matches(
            json!({"payload":{"protocol":"sctp","field":"dport"}}),
            json!({"range":[5000,5010]}),
        )));
        policy.rules[0].negate.push("dport".into());
        assert!(policy.compile(DEFAULT_TABLE, false).is_err());
        assert!(compile_value("protocol", "unknown").is_err());
    }
    #[test]
    fn multiple_interfaces_compile_to_sets() {
        let mut p: Policy = serde_json::from_value(json!({"objects":[],"rules":[{"name":"interfaces","id":"a","chain":"forward","src":"","dst":"","service":"","input":"lo,enp3s0","output":"usb0,wlan0","action":"accept","target":"","enabled":true,"log":false,"comment":""}]})).unwrap();
        let compiled = p.compile(DEFAULT_TABLE, false).unwrap().to_string();
        assert!(compiled.contains("iifname") && compiled.contains("oifname"));
        assert!(compiled.contains("\"set\":[\"lo\",\"enp3s0\"]"));
        assert!(compiled.contains("\"set\":[\"usb0\",\"wlan0\"]"));
        for invalid in ["lo,", "lo,lo", "lo,bad/name"] {
            p.rules[0].input = invalid.into();
            assert!(p.compile(DEFAULT_TABLE, false).is_err());
        }
        p.rules[0].input = "lo".into();
        assert!(p.compile(DEFAULT_TABLE, false).is_ok());
    }
    #[test]
    fn bounded_logging_does_not_change_verdict() {
        let mut p:Policy=serde_json::from_value(json!({"objects":[],"rules":[{"name":"drop","id":"a","chain":"input","src":"","dst":"","service":"","input":"","output":"","action":"drop","target":"","enabled":true,"log":true,"comment":""}]})).unwrap();
        let v = p.compile(DEFAULT_TABLE, true).unwrap();
        assert_eq!(v["nftables"][0], delete_table(DEFAULT_TABLE));
        let rules = v["nftables"].as_array().unwrap();
        assert!(rules[9].to_string().contains("limit"));
        assert!(!rules[10].to_string().contains("limit"));
        assert!(rules[10].to_string().contains("drop"));
        p.rules[0].src = Operand::Reference("gone".into());
        assert!(p.compile(DEFAULT_TABLE, false).is_err());
    }
}
