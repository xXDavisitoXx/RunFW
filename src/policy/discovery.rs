use super::{MAX_RULE_BYTES, MAX_RULES, Operand, Policy, Rule, addresses, ports, valid_text};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::hash::{DefaultHasher, Hash, Hasher};

pub fn candidates(rows: &[Value], template: &Policy, target_table: &str) -> BTreeMap<usize, Rule> {
    let identity = |item: &Value, table: &str, chain: &str| {
        Some((
            item["family"].as_str()?.to_owned(),
            item[table].as_str()?.to_owned(),
            item[chain].as_str()?.to_owned(),
        ))
    };
    let chains: HashMap<_, _> = rows
        .iter()
        .filter_map(|row| {
            let chain = row.get("chain")?;
            let hook = chain["hook"].as_str()?;
            if chain["type"] == "filter"
                && chain["prio"] == 0
                && matches!(hook, "prerouting" | "input" | "forward" | "output" | "postrouting")
            {
                Some((identity(chain, "table", "name")?, hook))
            } else {
                None
            }
        })
        .collect();
    let Ok(compiled) = template.compile(target_table, false) else {
        return BTreeMap::new();
    };
    let mut remaining = MAX_RULE_BYTES - rule_bytes(&compiled);
    rows.iter()
        .enumerate()
        .filter_map(|(index, row)| {
            let rule = row.get("rule")?;
            let key = identity(rule, "table", "chain")?;
            let hook = chains.get(&key)?;
            let rule = candidate(rule, &key.0, hook, index)?;
            // Validate against the same model and budget as a saved policy.
            let compiled = Policy {
                rules: vec![rule.clone()],
                ..Policy::default()
            }
            .compile(target_table, false)
            .ok()?;
            remaining = remaining.checked_sub(rule_bytes(&compiled))?;
            Some((index, rule))
        })
        .take(MAX_RULES - template.rules.len())
        .collect()
}

fn candidate(native: &Value, family: &str, hook: &str, index: usize) -> Option<Rule> {
    let expressions = native["expr"].as_array()?;
    let (verdict, conditions) = expressions.split_last()?;
    let action = ["accept", "drop"].into_iter().find(|action| {
        verdict.as_object().is_some_and(|object| object.len() == 1)
            && verdict.get(action).is_some_and(Value::is_null)
    })?;
    let comment = native["comment"].as_str().unwrap_or_default();
    let mut hash = DefaultHasher::new();
    for field in ["family", "table", "chain", "expr"] {
        native[field].to_string().hash(&mut hash);
    }
    native["handle"]
        .as_u64()
        .unwrap_or(index as u64)
        .hash(&mut hash);
    let id = format!("import-{:016x}", hash.finish());
    let mut rule = Rule::allow(&id, "Regla de nftables", hook);
    if valid_text(comment, "") {
        rule.name = comment.to_owned();
    }
    if valid_text(&rule.name, comment) {
        rule.comment = comment.to_owned();
    }
    rule.action = action.into();
    rule.family = match family {
        "inet" => String::new(),
        "ip" | "ip6" => family.to_owned(),
        _ => return None,
    };
    rule.counter = false;
    let mut index = 0;
    while index < conditions.len() {
        let condition = &conditions[index];
        if condition.as_object()?.len() != 1 {
            return None;
        }
        if let Some(counter) = condition.get("counter") {
            if index + 1 != conditions.len() || !(counter.is_null() || counter.is_object()) {
                return None;
            }
            rule.counter = true;
        } else if condition["match"]["left"]["meta"]["key"] == "l4proto" {
            import_combined_port(&mut rule, condition, conditions.get(index + 1)?)?;
            index += 1;
        } else {
            import_match(&mut rule, condition.get("match")?)?;
        }
        index += 1;
    }
    Some(rule)
}

fn import_combined_port(rule: &mut Rule, guard: &Value, port_match: &Value) -> Option<()> {
    let guard = guard.get("match")?;
    if guard["op"] != "==" || guard["left"] != serde_json::json!({"meta":{"key":"l4proto"}}) {
        return None;
    }
    let protocols = guard["right"]["set"].as_array()?;
    if protocols.len() != 2
        || !protocols.contains(&serde_json::json!("tcp"))
        || !protocols.contains(&serde_json::json!("udp"))
    {
        return None;
    }
    let port_match = port_match.get("match")?;
    if port_match["left"] != serde_json::json!({"payload":{"base":"th","offset":16,"len":16}})
        || !matches!(port_match["op"].as_str(), Some("==" | "!="))
        || !matches!(rule.service, Operand::Reference(ref id) if id.is_empty())
    {
        return None;
    }
    let right = &port_match["right"];
    let literal = if let Some(port) = right.as_u64() {
        port.to_string()
    } else {
        let [start, end] = right.get("range")?.as_array()?.as_slice() else {
            return None;
        };
        format!("{}-{}", start.as_u64()?, end.as_u64()?)
    };
    ports(&literal).ok()?;
    if port_match["op"] == "!=" {
        rule.negate.push("dport".into());
    }
    rule.service = Operand::Inline {
        kind: "tcp-udp".into(),
        value: literal,
    };
    Some(())
}

fn rule_bytes(compiled: &Value) -> usize {
    compiled["nftables"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|command| command["add"].get("rule").is_some())
        .map(|command| command.to_string().len())
        .sum()
}

fn import_match(rule: &mut Rule, value: &Value) -> Option<()> {
    let right = value.get("right")?;
    let left = value.get("left")?.as_object()?;
    let op = value["op"].as_str()?;
    if left.len() != 1 || !matches!(op, "==" | "!=") {
        return None;
    }
    if let Some(meta) = left.get("meta") {
        let field = match meta["key"].as_str()? {
            "iifname" => &mut rule.input,
            "oifname" => &mut rule.output,
            _ => return None,
        };
        let name = if let Some(names) = right.get("set") {
            names.as_array()?.iter().map(Value::as_str).collect::<Option<Vec<_>>>()?.join(",")
        } else {
            right.as_str()?.to_owned()
        };
        if op != "==" || !field.is_empty() || name.is_empty() {
            return None;
        }
        *field = name.to_owned();
        return Some(());
    }
    if let Some(ct) = left.get("ct") {
        if op != "==" || ct.as_object()?.len() != 1 || ct["key"] != "state" || !rule.ct.is_empty() {
            return None;
        }
        rule.ct = match right.get("set") {
            Some(set) => set
                .as_array()?
                .iter()
                .map(Value::as_str)
                .collect::<Option<Vec<_>>>()?
                .join(","),
            None => right.as_str()?.to_owned(),
        };
        return (!rule.ct.is_empty()).then_some(());
    }
    let payload = left.get("payload")?;
    let protocol = payload["protocol"].as_str()?;
    let field = payload["field"].as_str()?;
    let (operand, kind, literal) = match (protocol, field) {
        ("ip" | "ip6", "saddr" | "daddr") => {
            let items = right
                .get("set")
                .and_then(Value::as_array)
                .map(Vec::as_slice);
            let literal = items
                .unwrap_or(std::slice::from_ref(right))
                .iter()
                .map(|item| {
                    if let Some(address) = item.as_str() {
                        return Some(address.to_owned());
                    }
                    let prefix = item.get("prefix")?;
                    Some(format!(
                        "{}/{}",
                        prefix["addr"].as_str()?,
                        prefix["len"].as_u64()?
                    ))
                })
                .collect::<Option<Vec<_>>>()?
                .join(",");
            let (derived, _) = addresses(&literal).ok()?;
            if derived != protocol {
                return None;
            }
            let operand = if field == "saddr" {
                &mut rule.src
            } else {
                &mut rule.dst
            };
            (operand, "address", literal)
        }
        ("tcp" | "udp" | "sctp" | "dccp", "dport") => {
            let literal = if let Some(port) = right.as_u64() {
                port.to_string()
            } else {
                let [start, end] = right.get("range")?.as_array()?.as_slice() else {
                    return None;
                };
                format!("{}-{}", start.as_u64()?, end.as_u64()?)
            };
            ports(&literal).ok()?;
            (&mut rule.service, protocol, literal)
        }
        _ => return None,
    };
    if !matches!(operand, Operand::Reference(id) if id.is_empty()) {
        return None;
    }
    if op == "!=" {
        rule.negate.push(field.to_owned());
    }
    *operand = Operand::Inline {
        kind: kind.to_owned(),
        value: literal,
    };
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn imports_routing_filter_hooks_but_not_nat() {
        let mut rows = vec![];
        for (name, hook, ty, prio) in [
            ("before", "prerouting", "filter", 0),
            ("after", "postrouting", "filter", 0),
            ("nat", "prerouting", "nat", -100),
        ] {
            rows.push(json!({"chain":{"family":"inet","table":"legacy","name":name,"hook":hook,"type":ty,"prio":prio}}));
            rows.push(json!({"rule":{"family":"inet","table":"legacy","chain":name,"expr":[{"drop":null}]}}));
        }
        let found = candidates(&rows, &Policy::default(), "managed");
        assert_eq!(found.len(), 2);
        assert_eq!(found[&1].chain, "prerouting");
        assert_eq!(found[&3].chain, "postrouting");
    }

    #[test]
    fn imports_previous_runfw_tcp_udp_rule() {
        let native = json!({
            "family":"inet", "table":"runfw", "chain":"input", "handle":4,
            "comment":"runfw-7d322801bf790bf501d3d3342e8231d8",
            "expr":[
                {"match":{"op":"==","left":{"meta":{"key":"l4proto"}},"right":{"set":["tcp","udp"]}}},
                {"match":{"op":"==","left":{"payload":{"base":"th","offset":16,"len":16}},"right":22}},
                {"counter":{"packets":0,"bytes":0}},
                {"accept":null}
            ]
        });
        let rule = candidate(&native, "inet", "input", 0).unwrap();
        assert_eq!(
            rule.service,
            Operand::Inline {
                kind: "tcp-udp".into(),
                value: "22".into()
            }
        );
        assert!(rule.counter);
        let compiled = Policy {
            rules: vec![rule],
            ..Policy::default()
        }
        .compile("runfw_managed", false)
        .unwrap();
        let expressions = &compiled["nftables"][8]["add"]["rule"]["expr"];
        assert!(expressions.as_array().unwrap().contains(&native["expr"][0]));
        assert!(expressions.as_array().unwrap().contains(&native["expr"][1]));
    }

    #[test]
    fn rejects_unguarded_transport_header_and_other_protocols() {
        let mut native = json!({"expr":[
            {"match":{"op":"==","left":{"meta":{"key":"l4proto"}},"right":{"set":["tcp","udp"]}}},
            {"match":{"op":"==","left":{"payload":{"base":"th","offset":16,"len":16}},"right":22}},
            {"accept":null}
        ]});
        assert!(candidate(&native, "inet", "input", 0).is_some());
        native["expr"].as_array_mut().unwrap().remove(0);
        assert!(candidate(&native, "inet", "input", 0).is_none());
        native["expr"].as_array_mut().unwrap().insert(0, json!({"match":{"op":"==","left":{"meta":{"key":"l4proto"}},"right":{"set":["tcp","sctp"]}}}));
        assert!(candidate(&native, "inet", "input", 0).is_none());
    }

    #[test]
    fn offers_previous_runfw_rule_as_import_candidate() {
        let rows = vec![
            json!({"table":{"family":"inet","name":"runfw"}}),
            json!({"chain":{"family":"inet","table":"runfw","name":"input","type":"filter","hook":"input","prio":0,"policy":"drop"}}),
            json!({"rule":{"family":"inet","table":"runfw","chain":"input","comment":"runfw-7d322801bf790bf501d3d3342e8231d8","expr":[
                {"match":{"op":"==","left":{"meta":{"key":"l4proto"}},"right":{"set":["tcp","udp"]}}},
                {"match":{"op":"==","left":{"payload":{"base":"th","offset":16,"len":16}},"right":22}},
                {"counter":{"packets":0,"bytes":0}}, {"accept":null}
            ]}}),
        ];
        let imported = candidates(&rows, &Policy::initial(None, 8443), "runfw_managed");
        assert_eq!(
            imported.get(&2).unwrap().service,
            Operand::Inline {
                kind: "tcp-udp".into(),
                value: "22".into()
            }
        );
    }
}
