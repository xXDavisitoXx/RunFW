use crate::{
    Result, ensure, now,
    policy::{DEFAULT_TABLE, Policy, delete_table},
    token,
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{collections::HashMap, net::IpAddr, os::unix::fs::PermissionsExt, path::Path, process::Stdio, time::Duration};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{UnixListener, UnixStream},
    time::timeout,
};

#[derive(Default, Serialize, Deserialize, Clone)]
pub struct Command {
    pub op: String,
    #[serde(default)]
    pub version: u64,
    pub policy: Option<Policy>,
    #[serde(default)]
    pub actor: String,
    #[serde(default)]
    pub peer: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub listen: Option<Listen>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Listen {
    pub ip: String,
    pub port: u16,
}

impl Listen {
    fn address(&self) -> Option<IpAddr> {
        self.ip.parse().ok()
    }

    fn validate(&self) -> Result<()> {
        ensure(
            self.port >= 1024 && (self.ip == "*" || self.address().is_some()),
            "Dirección o puerto inválido",
        )
    }
}

#[derive(Default, Serialize, Deserialize, Clone)]
struct State {
    #[serde(default)]
    alternate_table: bool,
    version: u64,
    staged: Option<Policy>,
    active: Option<Policy>,
    previous: Option<Policy>,
    #[serde(default)]
    older: Option<Policy>,
    can_revert: bool,
    #[serde(default)]
    history_version: u8,
    snapshot: Option<Value>,
    pending: Option<Pending>,
    #[serde(default)]
    listen: Option<Listen>,
}

#[derive(Serialize, Deserialize, Clone)]
struct Pending {
    next: Option<Policy>,
    tag: String,
    until: u64,
    peer: String,
    snapshot: Option<Value>,
    reverting: bool,
    #[serde(default)]
    listen: Option<Listen>,
    #[serde(default)]
    original_snapshot: Option<Value>,
    #[serde(default)]
    restore_table: Option<String>,
}

fn open(path: &Path) -> Result<Connection> {
    let db = Connection::open(path)?;
    db.execute_batch(
        "PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS policy(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, ts INTEGER, actor TEXT, event TEXT);",
    )?;
    Ok(db)
}

fn load(db: &Connection) -> Result<State> {
    use rusqlite::OptionalExtension;
    let s: Option<String> = db
        .query_row("SELECT body FROM policy WHERE id=1", [], |row| row.get(0))
        .optional()?;
    let mut state: State = match s {
        Some(s) => serde_json::from_str(&s)?,
        None => State::default(),
    };
    // Older databases kept only one revision and used an absent table as the
    // first rollback target. Give them the original template instead.
    if state.history_version == 0 {
        if let Some(listen) = &state.listen {
            let template = Policy::initial(listen.address(), listen.port);
            if state.active.is_some() && state.previous.is_none() {
                state.previous = Some(template);
                state.can_revert = true;
            } else if state.active.is_some() && state.previous.as_ref() != Some(&template) {
                state.older = Some(template);
            }
        }
        state.history_version = 1;
    }
    Ok(state)
}

fn save(db: &mut Connection, s: &mut State, actor: &str, event: &str) -> Result<()> {
    s.version += 1;
    let tx = db.transaction()?;
    tx.execute(
        "REPLACE INTO policy VALUES(1, ?)",
        [serde_json::to_string(s)?],
    )?;
    tx.execute(
        "INSERT INTO audit(ts,actor,event) VALUES(?,?,?)",
        rusqlite::params![now() as i64, actor, event],
    )?;
    tx.commit()?;
    Ok(())
}

pub async fn output(bin: &str, args: &[&str], data: Vec<u8>) -> Result<Vec<u8>> {
    timeout(Duration::from_secs(8), async {
        let mut child = tokio::process::Command::new(bin)
            .env_clear()
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()?;
        let mut stdin = child.stdin.take().ok_or("stdin")?;
        let mut stdout = child.stdout.take().ok_or("stdout")?.take(4_194_305);
        let mut buf = vec![];
        tokio::try_join!(
            async {
                stdin.write_all(&data).await?;
                drop(stdin);
                Ok(())
            },
            stdout.read_to_end(&mut buf)
        )?;
        ensure(buf.len() <= 4_194_304, "Respuesta demasiado grande")?;
        ensure(
            child.wait().await?.success(),
            "El sistema rechazó la operación. Verifica permisos, sintaxis y compatibilidad",
        )?;
        Ok(buf)
    })
    .await?
}

fn nft_bin() -> Result<&'static str> {
    ["/usr/sbin/nft", "/usr/bin/nft", "/sbin/nft"]
        .into_iter()
        .find(|p| Path::new(p).is_file())
        .ok_or_else(|| "nft no encontrado".into())
}

async fn nft(args: &[&str], data: Vec<u8>) -> Result<Value> {
    let buf = output(nft_bin()?, args, data).await?;
    Ok(if buf.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&buf)?
    })
}

const ALTERNATE_TABLE: &str = "runfw_managed";

impl State {
    fn table(&self) -> &'static str {
        if self.alternate_table {
            ALTERNATE_TABLE
        } else {
            DEFAULT_TABLE
        }
    }

    fn first_apply(&self) -> bool {
        self.active.is_none() && self.snapshot.is_none()
    }

}

fn rows(value: &Value) -> Result<&[Value]> {
    value["nftables"]
        .as_array()
        .map(Vec::as_slice)
        .ok_or_else(|| "Respuesta nft inválida".into())
}

fn has_table(rows: &[Value], table: &str) -> bool {
    rows.iter().any(|r| r["table"]["family"] == "inet" && r["table"]["name"] == table)
}

fn dashboard_counts(table: &Value) -> Result<Value> {
    let rows = rows(table)?;
    let chains: HashMap<_, _> = rows.iter().filter_map(|row| {
        let chain = row.get("chain")?;
        Some((chain["name"].as_str()?, (chain["type"].as_str()?, chain["hook"].as_str()?)))
    }).collect();
    let mut counts = HashMap::<_, u128>::new();
    let mut policies = vec![];
    for row in rows {
        let Some(rule) = row.get("rule") else { continue };
        let Some(&(kind, hook)) = rule["chain"].as_str().and_then(|name| chains.get(name)) else { continue };
        if !rule["comment"].as_str().is_some_and(|comment| comment.starts_with("runfw-")) {
            continue;
        }
        let Some(expr) = rule["expr"].as_array() else { continue };
        let Some(action) = expr.last().and_then(Value::as_object).and_then(|stmt| stmt.keys().next()) else { continue };
        if !matches!(
            (kind, action.as_str()),
            ("filter", "accept" | "drop" | "reject") | ("nat", "dnat" | "snat" | "masquerade" | "redirect")
        ) {
            continue;
        }
        if let Some(packets) = expr.iter().find_map(|stmt| stmt["counter"]["packets"].as_u64()) {
            *counts.entry((kind, hook, action)).or_default() += u128::from(packets);
            policies.push(json!({"id":rule["comment"].as_str().unwrap().trim_start_matches("runfw-"),"packets":packets.to_string(),"kind":kind}));
        }
    }

    let mut result = json!({"filter": {}, "nat": {}, "policies":policies});
    for ((kind, hook, action), packets) in counts {
        result[kind][hook][action.as_str()] = json!(packets.to_string());
    }
    Ok(result)
}

async fn current(table: &str) -> Result<Option<Value>> {
    let tables = nft(&["-j", "list", "tables"], vec![]).await?;
    if !has_table(rows(&tables)?, table) {
        return Ok(None);
    }
    let mut list = nft(&["-s", "-j", "list", "table", "inet", table], vec![]).await?;
    let rows = list["nftables"]
        .as_array_mut()
        .ok_or("Respuesta nft inválida")?;
    rows.retain(|row| row.get("metainfo").is_none());
    ensure(
        rows.first().is_some_and(|r| r["table"]["name"] == table),
        "Tabla desconocida",
    )?;
    Ok(Some(list))
}

async fn table_text(table: &str) -> Result<String> {
    Ok(String::from_utf8(output(nft_bin()?, &["-s", "list", "table", "inet", table], vec![]).await?)?)
}

async fn restore_table(table: &str, original: &str) -> Result<()> {
    let data = format!("delete table inet {table}\n{original}\n").into_bytes();
    output(nft_bin()?, &["-c", "-f", "-"], data.clone()).await?;
    output(nft_bin()?, &["-f", "-"], data).await?;
    ensure(current(table).await?.is_some(), "No se pudo restaurar la tabla anterior")
}

fn ownership_chain(chain: &Value) -> bool {
    if chain["family"] != "inet"
        || !matches!(chain["table"].as_str(), Some(DEFAULT_TABLE | ALTERNATE_TABLE))
        || !chain["hook"].is_null()
    {
        return false;
    }
    let Some(name) = chain["name"].as_str() else {
        return false;
    };
    if let Some(version) = name.strip_prefix("runfw-restore-") {
        return !version.is_empty() && version.bytes().all(|byte| byte.is_ascii_digit());
    }
    name.strip_prefix("runfw-").is_some_and(|tag| {
        tag.len() == 48 && tag.bytes().all(|byte| byte.is_ascii_hexdigit())
    })
}

fn is_owned_table(live: &Value) -> Result<bool> {
    Ok(rows(live)?.iter().any(|row| ownership_chain(&row["chain"])))
}

/// Remove only tables carrying RunFW's ownership chain. This command runs
/// after the services have stopped, before their state and binary are removed.
pub async fn cleanup() -> Result<()> {
    for table in [DEFAULT_TABLE, ALTERNATE_TABLE] {
        let Some(live) = current(table).await? else { continue };
        if !is_owned_table(&live)? {
            continue;
        }
        let data = serde_json::to_vec(&json!({"nftables": [delete_table(table)]}))?;
        nft(&["-j", "-c", "-f", "-"], data.clone()).await?;
        // Check ownership again immediately before deleting the live table.
        let Some(latest) = current(table).await? else { continue };
        ensure(latest == live, "La tabla nftables cambió durante la desinstalación")?;
        nft(&["-j", "-f", "-"], data).await?;
    }
    Ok(())
}

async fn discover(managed_table: Option<&str>, template: Option<&Policy>) -> Result<Value> {
    let mut value = nft(&["-s", "-a", "-j", "list", "ruleset"], vec![]).await?;
    let rows = value["nftables"]
        .as_array_mut()
        .ok_or("Respuesta nft inválida")?;
    let runfw_tables: Vec<_> = rows
        .iter()
        .filter_map(|row| {
            let chain = row.get("chain")?;
            ownership_chain(chain).then(|| chain["table"].as_str().unwrap_or_default().to_owned())
        })
        .collect();
    rows.retain(|row| {
        if row.get("metainfo").is_some() || ownership_chain(&row["chain"]) {
            return false;
        }
        let Some(table) = managed_table else {
            return true;
        };
        !row.as_object().into_iter().flatten().any(|(kind, data)| {
            data["family"] == "inet"
                && (data["table"] == table || (kind == "table" && data["name"] == table))
        })
    });
    if let Some(template) = template {
        value["candidates"] = json!(crate::policy::discovery::candidates(rows, template, ALTERNATE_TABLE));
    }
    value["runfw_tables"] = json!(runfw_tables);
    Ok(value)
}

fn batch(table: &str, next: &Option<Policy>, exists: bool, tag: &str) -> Result<Value> {
    match next {
        Some(p) => {
            let mut v = p.compile(table, exists)?;
            // An unhooked chain marks ownership even on nft builds without table comments.
            v["nftables"]
                .as_array_mut()
                .ok_or("Lote inválido")?
                .push(json!({"add":{"chain":{"family":"inet","table":table,"name":tag}}}));
            Ok(v)
        }
        None => Ok(json!({"nftables":if exists{vec![delete_table(table)]}else{vec![]}})),
    }
}

fn preserve_counters(batch: &mut Value, live: &Value) {
    let mut previous = HashMap::new();
    for row in live["nftables"].as_array().into_iter().flatten() {
        let rule = &row["rule"];
        if let (Some(comment), Some(counter)) = (
            rule["comment"].as_str(),
            rule["expr"].as_array().and_then(|expr| expr.iter().find_map(|e| e.get("counter"))),
        ) {
            previous.insert(comment, counter.clone());
        }
    }
    for row in batch["nftables"].as_array_mut().into_iter().flatten() {
        let Some(rule) = row.get_mut("add").and_then(|add| add.get_mut("rule")) else {
            continue;
        };
        if let Some(comment) = rule["comment"].as_str()
            && let Some(counter) = previous.get(comment)
            && let Some(expr) = rule["expr"].as_array_mut()
            && let Some(target) = expr.iter_mut().find(|e| e.get("counter").is_some())
        {
            target["counter"] = counter.clone();
        }
    }
}

async fn install(
    table: &str,
    next: &Option<Policy>,
    expected: &Option<Value>,
    tag: &str,
) -> Result<Option<Value>> {
    let mut commands = batch(table, next, expected.is_some(), tag)?;
    if expected.is_some() && next.is_some() {
        let live = nft(&["-j", "list", "table", "inet", table], vec![]).await?;
        preserve_counters(&mut commands, &live);
    }
    let data = serde_json::to_vec(&commands)?;
    nft(&["-j", "-c", "-f", "-"], data.clone()).await?;
    ensure(&current(table).await? == expected, "Cambios externos detectados")?;
    nft(&["-j", "-f", "-"], data).await?;
    let actual = current(table).await?;
    ensure(
        owned(&actual, next, tag),
        "No se ha podido verificar la tabla",
    )?;
    Ok(actual)
}

fn owned(actual: &Option<Value>, p: &Option<Policy>, tag: &str) -> bool {
    match (actual, p) {
        (Some(v), Some(_)) => v["nftables"]
            .as_array()
            .is_some_and(|rows| rows.iter().any(|r| r["chain"]["name"] == tag)),
        (None, None) => true,
        _ => false,
    }
}

// Commit the recovery intent before touching netlink. On boot never install an unconfirmed candidate.
async fn recover(db: &mut Connection, boot: bool, force: bool) -> Result<()> {
    let mut s = load(db)?;
    if !boot
        && !s
            .pending
            .as_ref()
            .is_some_and(|p| force || p.until <= now())
    {
        return Ok(());
    }
    if !boot && s.pending.as_ref().is_some_and(|p| p.tag.is_empty()) {
        s.pending = None;
        return save(db, &mut s, "system", "rollback");
    }
    if boot && s.pending.is_none() && s.first_apply() {
        return Ok(());
    }
    let table = s.table();
    let actual = current(table).await?;
    if s.first_apply()
        && let Some(pending) = &s.pending
        && let Some(original) = &pending.restore_table
    {
        if actual != pending.original_snapshot {
            ensure(
                owned(&actual, &pending.next, &pending.tag) || (boot && actual.is_none()),
                "Conflicto al restaurar la tabla anterior. Revisión local necesaria",
            )?;
            restore_table(table, original).await?;
        }
        s.pending = None;
        return save(db, &mut s, "system", if boot { "restore" } else { "rollback" });
    }
    if actual != s.snapshot {
        let own_trial = s
            .pending
            .as_ref()
            .is_some_and(|p| owned(&actual, &p.next, &p.tag));
        let recovery_tag = format!("runfw-restore-{}", s.version);
        if owned(&actual, &s.active, &recovery_tag) {
            s.snapshot = actual;
        } else if own_trial || !s.first_apply() {
            ensure(
                own_trial || (boot && actual.is_none()),
                "Conflicto al recuperar la tabla. Revisión local necesaria",
            )?;
            s.snapshot = install(table, &s.active, &actual, &recovery_tag).await?;
        }
    }
    if s.pending.take().is_some() || boot {
        save(
            db,
            &mut s,
            "system",
            if boot { "restore" } else { "rollback" },
        )?;
    }
    Ok(())
}

async fn start_trial(
    db: &mut Connection,
    s: &mut State,
    c: &Command,
    next: Option<Policy>,
    listen: Option<Listen>,
    install_policy: bool,
) -> Result<()> {
    let table = s.table();
    let expected = if install_policy { current(table).await? } else { None };
    if install_policy && !s.first_apply() {
        ensure(expected == s.snapshot, "Cambios externos detectados")?;
    }
    let restore_text = if install_policy && s.first_apply() && expected.is_some() {
        Some(table_text(table).await?)
    } else {
        None
    };
    if restore_text.is_some() {
        ensure(current(table).await? == expected, "Cambios externos detectados")?;
    }
    s.alternate_table = table == ALTERNATE_TABLE;
    let tag = if install_policy {
        format!("runfw-{}", token())
    } else {
        String::new()
    };
    s.pending = Some(Pending {
        next: next.clone(),
        tag: tag.clone(),
        until: now() + 30,
        peer: c.peer.clone(),
        snapshot: s.snapshot.clone(),
        reverting: c.op == "revert",
        listen,
        original_snapshot: if restore_text.is_some() { expected.clone() } else { None },
        restore_table: restore_text,
    });
    if install_policy {
        save(db, s, &c.actor, "prepare")?;
        let actual = match install(table, &next, &expected, &tag).await {
            Ok(v) => v,
            Err(e) => {
                recover(db, false, true).await?;
                return Err(e);
            }
        };
        s.pending.as_mut().unwrap().snapshot = actual;
    }
    save(db, s, &c.actor, &c.op)
}

fn sync_web_rule(s: &State, mut policy: Policy) -> Policy {
    if let Some(listen) = &s.listen
        && (policy.has_web_rule()
            || s.staged
                .as_ref()
                .or(s.active.as_ref())
                .is_some_and(Policy::has_web_rule))
    {
        policy.set_web_access(listen.address(), listen.port);
    }
    policy
}

fn confirm_policy(s: &mut State, trial: Pending) {
    if trial.reverting {
        s.previous = s.older.take();
        s.can_revert = s.previous.is_some();
    } else {
        s.older = s.previous.take();
        s.previous = s.active.take().or_else(|| {
            s.listen.as_ref().map(|l| Policy::initial(l.address(), l.port))
        });
        s.can_revert = s.previous.is_some();
    }
    s.active = trial.next;
    s.snapshot = trial.snapshot;
    s.staged = None;
}

async fn listen_command(
    db: &mut Connection,
    mut s: State,
    c: Command,
    live: bool,
) -> Result<Value> {
    if c.op == "rollback_listen" {
        if s.pending.as_ref().is_some_and(|p| p.listen.is_some()) {
            recover(db, false, true).await?;
        }
        return Ok(json!({"listen":s.listen}));
    }
    let target = c.listen.clone().ok_or("Falta la dirección de escucha")?;
    target.validate()?;
    if c.op == "begin_listen" {
        ensure(s.pending.is_none(), "Hay una instalación pendiente")?;
        let mut next = s.active.clone();
        if let Some(policy) = &mut next
            && policy.has_web_rule()
        {
            policy.set_web_access(target.address(), target.port);
        }
        let install_policy = live && next != s.active;
        start_trial(db, &mut s, &c, next, Some(target), install_policy).await?;
        return Ok(json!({"until":s.pending.as_ref().unwrap().until}));
    }
    if s.pending.is_none() && s.listen.as_ref() == Some(&target) {
        return Ok(json!({}));
    }
    let trial = s.pending.take().ok_or("Sin cambio de escucha pendiente")?;
    ensure(
        trial.listen.as_ref() == Some(&target) && trial.until > now(),
        "Cambio de escucha caducado o distinto del solicitado",
    )?;
    if !trial.tag.is_empty() {
        ensure(
            owned(&trial.snapshot, &trial.next, &trial.tag) && current(s.table()).await? == trial.snapshot,
            "Cambios externos detectados",
        )?;
    }
    s.active = trial.next;
    s.snapshot = trial.snapshot;
    for policy in [&mut s.staged, &mut s.previous, &mut s.older].into_iter().flatten() {
        if policy.has_web_rule() {
            policy.set_web_access(target.address(), target.port);
        }
    }
    s.listen = Some(target);
    save(db, &mut s, &c.actor, &c.op)?;
    Ok(json!({}))
}

async fn dispatch(db: &mut Connection, c: Command, live: bool) -> Result<Value> {
    let mut s = load(db)?;
    if matches!(
        c.op.as_str(),
        "begin_listen" | "confirm_listen" | "rollback_listen"
    ) {
        return listen_command(db, s, c, live).await;
    }
    if c.op == "initial_policy" {
        let edited: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM audit WHERE event IN ('initial_policy','update','discard'))",
            [],
            |r| r.get(0),
        )?;
        if !edited
            && s.pending.is_none()
            && s.active.is_none()
            && s.staged.is_none()
            && !s.can_revert
        {
            let listen = c.listen.ok_or("Falta la dirección de escucha")?;
            listen.validate()?;
            let policy = Policy::initial(listen.address(), listen.port);
            policy.compile(DEFAULT_TABLE, false)?;
            s.listen = Some(listen);
            s.staged = Some(policy);
            save(db, &mut s, &c.actor, &c.op)?;
        }
        return Ok(json!({}));
    }
    if c.op == "dashboard" {
        if !live {
            return Ok(json!({"status":"editor"}));
        }
        let applied = s.pending.as_ref().map_or_else(|| s.active.is_some(), |p| p.next.is_some());
        if !applied {
            return Ok(json!({"status":"unapplied"}));
        }
        let table = nft(&["-j", "list", "table", "inet", s.table()], vec![]).await?;
        let policy = s.pending.as_ref().map_or(s.active.as_ref(), |p| p.next.as_ref());
        let names = serde_json::to_value(policy)?;
        let mut counts = dashboard_counts(&table)?;
        for entry in counts["policies"].as_array_mut().unwrap() {
            entry["name"] = names["rules"].as_array().and_then(|rules|
                rules.iter().find(|rule| rule["id"] == entry["id"])
            ).map(|rule| rule["name"].clone()).unwrap_or_else(|| entry["id"].clone());
        }
        let timestamp = now();
        return Ok(json!({"status":"ok","counts":counts,"now":timestamp}));
    }
    if c.op == "monitor" {
        ensure(live, "Solo disponible con el motor conectado")?;
        let tables = nft(&["-j", "list", "tables"], vec![]).await?;
        let table = if s
            .pending
            .as_ref()
            .map_or_else(|| s.active.is_some(), |p| p.next.is_some())
        {
            nft(&["-j", "list", "table", "inet", s.table()], vec![]).await?
        } else {
            Value::Null
        };
        return Ok(json!({"tables":tables["nftables"],"table":table["nftables"],"managed_table":(!table.is_null()).then(|| s.table())}));
    }
    if c.op == "history" {
        let mut q = db.prepare("SELECT ts,actor,event FROM audit ORDER BY id DESC LIMIT 100")?;
        let rows = q.query_map([], |r| {
            Ok(json!([
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?
            ]))
        })?;
        return Ok(json!(rows.collect::<rusqlite::Result<Vec<_>>>()?));
    }
    if c.op == "interfaces" {
        let mut names = std::fs::read_dir("/sys/class/net")?
            .map(|entry| Ok(entry?.file_name().into_string().map_err(|_| "Nombre de interfaz inválido")?))
            .collect::<Result<Vec<String>>>()?;
        names.sort();
        return Ok(json!({"interfaces": names}));
    }
    if c.op == "external_policy" {
        ensure(live, "Solo disponible con el motor conectado")?;
        return discover(None, None).await;
    }
    if c.op == "state" {
        let table = s.table();
        let mut external = None;
        let mut discovery_detail = None;
        let template = s.listen.as_ref().map(|l| Policy::initial(l.address(), l.port));
        if live && s.first_apply()
            && let Some(template) = &template
        {
            let trial_table = s.pending.as_ref()
                .filter(|p| !p.tag.is_empty())
                .map(|_| s.table());
            match discover(trial_table, Some(template)).await {
                Ok(discovery) => external = Some(discovery),
                Err(error) => discovery_detail = Some(error.to_string()),
            }
        }
        let (sync, counters, detail) = if live {
            let actual = current(table).await;
            match actual {
                Ok(actual)
                    if (s.first_apply() && s.pending.is_none())
                        || &actual
                            == s.pending
                                .as_ref()
                                .map(|p| &p.snapshot)
                                .unwrap_or(&s.snapshot) =>
                {
                    let live_table = if actual.is_some() {
                        nft(&["-j", "list", "table", "inet", table], vec![]).await.ok()
                    } else { None };
                    let counters = live_table.as_ref().map(|table| {
                        table["nftables"].as_array().into_iter().flatten().filter_map(|row| {
                            let rule = &row["rule"];
                            let comment = rule["comment"].as_str()?;
                            let counter = rule["expr"].as_array()?.iter().find_map(|expr| expr.get("counter"))?;
                            Some((comment.to_owned(), json!(counter["packets"].as_u64().unwrap_or(0))))
                        }).collect::<serde_json::Map<String, Value>>()
                    }).unwrap_or_default();
                    ("ok", counters, None)
                }
                Ok(_) => ("drift", serde_json::Map::new(), None),
                Err(error) => ("error", serde_json::Map::new(), Some(error.to_string())),
            }
        } else {
            ("editor", serde_json::Map::new(), None)
        };
        let initial_import = external.is_some() && s.staged.is_some() && s.pending.is_none()
            && !db.query_row(
                "SELECT EXISTS(SELECT 1 FROM audit WHERE event IN ('update','discard'))",
                [],
                |row| row.get::<_, bool>(0),
            )?;
        let pending = s.pending.as_ref().filter(|p| p.listen.is_none()).map(|p| {
            json!({"next":p.next,"until":p.until,"reverting":p.reverting})
        });
        return Ok(json!({
            "version": s.version,
            "active": s.active,
            "staged": s.staged,
            "previous": s.previous,
            "can_revert": s.can_revert,
            "default_policy": template,
            "pending": pending,
            "sync": sync,
            "sync_detail": detail,
            "managed_table": table,
            "external": external,
            "initial_import": initial_import,
            "discovery_detail": discovery_detail,
            "counters": counters,
            "now": now()
        }));
    }
    if c.op == "preview" {
        let table = s.table();
        return sync_web_rule(&s, c.policy.ok_or("Falta política")?)
            .compile(table, false);
    }
    ensure(
        c.version == s.version,
        "Versión desactualizada. Recarga antes de continuar",
    )?;
    ensure(
        !c.actor.is_empty() && c.actor.len() <= 48,
        "Usuario inválido",
    )?;
    if s.pending.is_some() {
        ensure(
            s.pending.as_ref().is_some_and(|p| p.listen.is_none()),
            "Confirma primero el cambio de escucha en Ajustes",
        )?;
        ensure(live, "Motor desconectado")?;
        if c.op == "cancel" {
            recover(db, false, true).await?;
            return Ok(json!({}));
        }
        ensure(c.op == "confirm", "Hay una instalación pendiente")?;
        let trial = s.pending.take().ok_or("Sin instalación")?;
        ensure(
            c.peer != trial.peer,
            "Confirma desde una conexión HTTPS nueva",
        )?;
        ensure(
            owned(&trial.snapshot, &trial.next, &trial.tag)
                && current(s.table()).await? == trial.snapshot
                && now() < trial.until,
            "Estado cambiado o plazo vencido",
        )?;
        confirm_policy(&mut s, trial);
    } else {
        match c.op.as_str() {
            "update" => {
                let p = sync_web_rule(&s, c.policy.ok_or("Falta la política")?);
                p.compile(s.table(), false)?;
                s.staged = Some(p);
            }
            "discard" => s.staged = None,
            "apply" | "revert" => {
                ensure(live, "Solo edición. El motor de sistema no está conectado")?;
                let reverting = c.op == "revert";
                let next = if reverting {
                    ensure(s.can_revert, "No hay una política anterior para revertir")?;
                    s.previous.clone()
                } else {
                    Some(s.staged.clone().ok_or("Primero pulsa Guardar política")?)
                };
                start_trial(db, &mut s, &c, next, None, true).await?;
                return Ok(json!({}));
            }
            _ => return Err("Operación inválida".into()),
        }
    }
    save(db, &mut s, &c.actor, &c.op)?;
    Ok(json!({}))
}

pub async fn local(path: &Path, c: Command) -> Result<Value> {
    dispatch(&mut open(path)?, c, false).await
}

async fn read_frame(stream: &mut UnixStream, limit: usize) -> Result<Vec<u8>> {
    let len = stream.read_u32().await? as usize;
    ensure(len <= limit, "Petición demasiado grande")?;
    let mut buf = vec![0; len];
    stream.read_exact(&mut buf).await?;
    Ok(buf)
}

async fn write_frame(stream: &mut UnixStream, data: &[u8]) -> Result<()> {
    stream.write_u32(data.len() as u32).await?;
    stream.write_all(data).await?;
    Ok(())
}

pub async fn call(path: &Path, c: Command) -> Result<Value> {
    timeout(Duration::from_secs(45), async {
        let mut conn = UnixStream::connect(path).await?;
        write_frame(&mut conn, &serde_json::to_vec(&c)?).await?;
        let v: Value = serde_json::from_slice(&read_frame(&mut conn, 8_388_608).await?)?;
        if let Some(err) = v["error"].as_str() {
            return Err(err.to_owned().into());
        }
        Ok(v["result"].clone())
    })
    .await?
}

pub fn bind(socket: &Path) -> Result<UnixListener> {
    if socket.exists() {
        use std::os::unix::fs::FileTypeExt;
        ensure(
            socket.symlink_metadata()?.file_type().is_socket(),
            "Ruta de socket inválida",
        )?;
        std::fs::remove_file(socket)?;
    }
    let listener = UnixListener::bind(socket)?;
    std::fs::set_permissions(socket, std::fs::Permissions::from_mode(0o660))?;
    Ok(listener)
}

pub async fn serve(dir: &Path, socket: &Path, restore: bool) -> Result<()> {
    let mut db = open(&dir.join("policy.db"))?;
    if restore {
        return recover(&mut db, true, false).await;
    }
    if load(&db)?.pending.is_some() {
        recover(&mut db, false, true).await?
    }
    let listener = bind(socket)?;
    let mut timer = tokio::time::interval(Duration::from_secs(1));
    loop {
        tokio::select! {biased;
            _=timer.tick()=>{
                if let Err(e)=recover(&mut db,false,false).await{
                    eprintln!("Recuperación pendiente: {e}");
                }
            },
            conn=listener.accept()=>{
                let (mut stream,_)=conn?;
                let Ok(Ok(data))=timeout(Duration::from_secs(2),read_frame(&mut stream,600_000)).await else{continue};
                let Ok(cmd)=serde_json::from_slice::<Command>(&data) else{continue};
                let reply=match dispatch(&mut db,cmd,true).await{
                    Ok(v)=>json!({"result":v}),Err(e)=>json!({"error":e.to_string()})
                };
                let _=timeout(Duration::from_secs(2),write_frame(&mut stream,&serde_json::to_vec(&reply)?)).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleanup_requires_a_runfw_ownership_chain() {
        let owned = json!({"nftables": [
            {"table": {"family": "inet", "name": "runfw"}},
            {"chain": {"family": "inet", "table": "runfw", "name": "runfw-restore-42"}}
        ]});
        assert!(is_owned_table(&owned).unwrap());
        let foreign = json!({"nftables": [
            {"table": {"family": "inet", "name": "runfw"}},
            {"chain": {"family": "inet", "table": "runfw", "name": "input", "hook": "input"}}
        ]});
        assert!(!is_owned_table(&foreign).unwrap());
    }

    #[test]
    fn dashboard_groups_live_rule_counters_by_type_hook_and_action() {
        let table = json!({"nftables":[
            {"chain":{"name":"input","type":"filter","hook":"input","policy":"drop"}},
            {"chain":{"name":"output","type":"filter","hook":"output"}},
            {"chain":{"name":"output_nat","type":"nat","hook":"output"}},
            {"rule":{"chain":"input","comment":"runfw-one","expr":[{"counter":{"packets":u64::MAX}},{"drop":null}]}},
            {"rule":{"chain":"input","comment":"runfw-two","expr":[{"counter":{"packets":5}},{"drop":null}]}},
            {"rule":{"chain":"input","comment":"runfw-three","expr":[{"counter":{"packets":0}},{"reject":null}]}},
            {"rule":{"chain":"input","comment":"runfw-four","expr":[{"accept":null}]}},
            {"rule":{"chain":"input","comment":"unmanaged","expr":[{"counter":{"packets":9}},{"accept":null}]}},
            {"rule":{"chain":"output","comment":"runfw-five","expr":[{"counter":{"packets":8}},{"accept":null}]}},
            {"rule":{"chain":"output_nat","comment":"runfw-six","expr":[{"log":{"prefix":"RunFW:six:redirect "}}]}},
            {"rule":{"chain":"output_nat","comment":"runfw-six","expr":[{"counter":{"packets":2}},{"redirect":{"port":8080}}]}}
        ]});
        assert_eq!(dashboard_counts(&table).unwrap(), json!({
            "filter": {"input":{"drop":"18446744073709551620","reject":"0"}, "output":{"accept":"8"}},
            "nat": {"output":{"redirect":"2"}},
            "policies":[
                {"id":"one","packets":u64::MAX.to_string(),"kind":"filter"},
                {"id":"two","packets":"5","kind":"filter"},
                {"id":"three","packets":"0","kind":"filter"},
                {"id":"five","packets":"8","kind":"filter"},
                {"id":"six","packets":"2","kind":"nat"}
            ]
        }));
    }

    #[test]
    fn applying_policy_keeps_matching_rule_counters() {
        let live = json!({"nftables":[{"rule":{"comment":"runfw-a","expr":[{"counter":{"packets":42,"bytes":2048}}]}}]});
        let mut commands = json!({"nftables":[
            {"add":{"table":{"family":"inet","name":"runfw"}}},
            {"add":{"chain":{"family":"inet","table":"runfw","name":"input"}}},
            {"add":{"rule":{"comment":"runfw-a","expr":[{"counter":null},{"accept":null}]}}},
            {"add":{"rule":{"comment":"runfw-b","expr":[{"counter":null}]}}},
            {"add":{"rule":{"comment":"runfw-a","expr":[{"log":null}]}}}
        ]});
        preserve_counters(&mut commands, &live);
        assert_eq!(commands["nftables"][0], json!({"add":{"table":{"family":"inet","name":"runfw"}}}));
        assert_eq!(commands["nftables"][1], json!({"add":{"chain":{"family":"inet","table":"runfw","name":"input"}}}));
        assert_eq!(commands["nftables"][2]["add"]["rule"]["expr"][0]["counter"], json!({"packets":42,"bytes":2048}));
        assert!(commands["nftables"][3]["add"]["rule"]["expr"][0]["counter"].is_null());
        assert!(commands["nftables"][4]["add"]["rule"]["expr"][0].get("counter").is_none());
    }
    fn sample() -> Policy {
        let rules=[("input","accept","lan","web",""),("forward","drop","","",""),("output","reject","","",""),("prerouting","dnat","lan","","192.0.2.2"),("postrouting","masquerade","","",""),("postrouting","snat","lan","","192.0.2.3"),("input","accept","v6","",""),("prerouting","drop","lan","web",""),("postrouting","accept","v6","","")].into_iter().enumerate().map(|(i,(hook,action,src,service,target))|
            json!({"name":"Prueba","ct":if i==0{"established,related"}else{"new"},"negate":if i==0{vec!["dport"]}else{vec![]},"id":format!("rule-{i}"),"chain":hook,"src":src,"dst":"","service":service,"input":"","output":"","action":action,"target":target,"enabled":true,"log":true,"comment":""})).collect::<Vec<_>>();
        serde_json::from_value(json!({"drop_by_default":["forward"],"objects":[
            {"id":"lan","name":"LAN","kind":"address","value":"192.0.2.0/24,198.51.100.1","comment":""},
            {"id":"v6","name":"IPv6","kind":"address","value":"2001:db8::/32","comment":""},
            {"id":"web","name":"Web","kind":"tcp","value":"80-443","comment":""}
        ],"rules":rules})).unwrap()
    }
    fn cmd(op: &str, version: u64) -> Command {
        Command {
            op: op.into(),
            actor: "admin".into(),
            peer: "a".into(),
            version,
            policy: (op == "update").then(sample),
            listen: None,
        }
    }

    #[tokio::test]
    async fn staged_edits_are_versioned() {
        let mut db = open(Path::new(":memory:")).unwrap();
        dispatch(&mut db, cmd("update", 0), true).await.unwrap();
        assert_eq!(load(&db).unwrap().staged, Some(sample()));
        assert!(load(&db).unwrap().active.is_none());
        assert!(load(&db).unwrap().pending.is_none());
        assert!(dispatch(&mut db, cmd("discard", 0), false).await.is_err());
        assert!(dispatch(&mut db, cmd("apply", 1), false).await.is_err());
        dispatch(&mut db, cmd("discard", 1), false).await.unwrap();
        assert!(load(&db).unwrap().staged.is_none());
    }

    #[test]
    fn revert_walks_back_to_template_without_toggling() {
        let listen = Listen { ip: "*".into(), port: 8443 };
        let template = Policy::initial(None, 8443);
        let first = sample();
        let mut second = first.clone();
        second.objects.clear();
        second.rules.clear();
        let mut state = State { listen: Some(listen), ..Default::default() };
        let trial = |next, reverting| Pending {
            next: Some(next), tag: String::new(), until: 0, peer: String::new(),
            snapshot: None, reverting, listen: None, original_snapshot: None, restore_table: None,
        };

        confirm_policy(&mut state, trial(first.clone(), false));
        assert_eq!(state.previous, Some(template.clone()));
        confirm_policy(&mut state, trial(second, false));
        assert_eq!(state.previous, Some(first.clone()));
        assert_eq!(state.older, Some(template.clone()));
        confirm_policy(&mut state, trial(first, true));
        assert_eq!(state.previous, Some(template.clone()));
        confirm_policy(&mut state, trial(template.clone(), true));
        assert_eq!(state.active, Some(template));
        assert!(!state.can_revert);
    }

    #[test]
    fn old_first_revision_migrates_to_template() {
        let db = open(Path::new(":memory:")).unwrap();
        let old = State {
            active: Some(sample()), can_revert: true,
            listen: Some(Listen { ip: "*".into(), port: 8443 }),
            ..Default::default()
        };
        db.execute("INSERT INTO policy(id,body) VALUES(1,?)", [serde_json::to_string(&old).unwrap()]).unwrap();
        let loaded = load(&db).unwrap();
        assert_eq!(loaded.previous, Some(Policy::initial(None, 8443)));
        assert_eq!(loaded.history_version, 1);
    }

    #[test]
    #[ignore = "requires unprivileged user and network namespaces"]
    fn nft_in_new_namespace() {
        let parent = std::fs::read_link("/proc/self/ns/net").unwrap();
        let status = std::process::Command::new("unshare")
            .args(["--user", "--map-root-user", "--net"])
            .arg(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "engine::tests::isolated_nft",
                "--ignored",
                "--nocapture",
            ])
            .env("RUNFW_PARENT_NS", parent)
            .status()
            .unwrap();
        assert!(status.success());
    }

    #[tokio::test]
    #[ignore = "only via nft_in_new_namespace"]
    async fn isolated_nft() {
        let parent = std::env::var_os("RUNFW_PARENT_NS").unwrap();
        assert_ne!(
            std::fs::read_link("/proc/self/ns/net").unwrap().as_os_str(),
            parent
        );
        assert!(current(DEFAULT_TABLE).await.unwrap().is_none());
        let listen = |port| {
            Some(Listen {
                ip: "*".into(),
                port,
            })
        };
        let mut initial = open(Path::new(":memory:")).unwrap();
        let mut setup = cmd("initial_policy", 0);
        setup.listen = listen(8443);
        dispatch(&mut initial, setup.clone(), true).await.unwrap();
        dispatch(&mut initial, setup, true).await.unwrap();
        let seeded = load(&initial).unwrap();
        assert_eq!(seeded.version, 1);
        assert_eq!(seeded.staged, Some(Policy::initial(None, 8443)));
        assert!(current(DEFAULT_TABLE).await.unwrap().is_none());
        dispatch(&mut initial, cmd("apply", seeded.version), true)
            .await
            .unwrap();
        let mut confirm = cmd("confirm", load(&initial).unwrap().version);
        confirm.peer = "b".into();
        dispatch(&mut initial, confirm, true).await.unwrap();
        let mut change = cmd("begin_listen", 0);
        change.listen = listen(9443);
        dispatch(&mut initial, change.clone(), true).await.unwrap();
        let trial = load(&initial).unwrap().pending.unwrap();
        assert_eq!(trial.next, Some(Policy::initial(None, 9443)));
        assert_eq!(current(DEFAULT_TABLE).await.unwrap(), trial.snapshot);
        let snapshot = trial.snapshot.unwrap();
        let web_rule = snapshot["nftables"]
            .as_array()
            .unwrap()
            .iter()
            .find(|row| row["rule"]["comment"] == "runfw-runfw-web-access")
            .unwrap();
        assert!(
            web_rule["rule"]["expr"]
                .as_array()
                .unwrap()
                .iter()
                .any(|e| {
                    e["match"]["left"]["payload"] == json!({"protocol":"tcp","field":"dport"})
                        && e["match"]["right"] == 9443
                })
        );
        dispatch(&mut initial, cmd("rollback_listen", 0), true)
            .await
            .unwrap();
        let restored = load(&initial).unwrap();
        assert_eq!(restored.active, Some(Policy::initial(None, 8443)));
        assert_eq!(current(DEFAULT_TABLE).await.unwrap(), restored.snapshot);
        change.listen = Some(Listen {
            ip: "192.0.2.10".into(),
            port: 9443,
        });
        dispatch(&mut initial, change.clone(), true).await.unwrap();
        change.op = "confirm_listen".into();
        dispatch(&mut initial, change.clone(), true).await.unwrap();
        let confirmed = load(&initial).unwrap();
        assert_eq!(
            confirmed.active,
            Some(Policy::initial(Some("192.0.2.10".parse().unwrap()), 9443))
        );
        assert_eq!(confirmed.listen, change.listen);
        assert!(confirmed.pending.is_none());
        assert_eq!(current(DEFAULT_TABLE).await.unwrap(), confirmed.snapshot);
        nft(&["delete", "table", "inet", "runfw"], vec![])
            .await
            .unwrap();

        let mut db = open(Path::new(":memory:")).unwrap();
        macro_rules! invoke {
            ($op:expr) => {{
                let mut c = cmd($op, load(&db).unwrap().version);
                if $op == "confirm" {
                    c.peer = "b".into();
                }
                dispatch(&mut db, c, true).await.unwrap()
            }};
        }
        nft(&["add", "table", "inet", "other"], vec![])
            .await
            .unwrap();
        let mut setup = cmd("initial_policy", 0);
        setup.listen = listen(8443);
        dispatch(&mut db, setup, true).await.unwrap();
        invoke!("update");
        let staged = load(&db).unwrap().staged;
        invoke!("apply");
        assert_eq!(invoke!("state")["sync"], "ok");
        let monitor = invoke!("monitor");
        assert!(
            monitor["table"]
                .as_array()
                .unwrap()
                .iter()
                .any(|e| e["chain"]["policy"] == "drop")
        );
        assert!(monitor["table"].to_string().contains("counter"));
        let v = load(&db).unwrap().version;
        assert!(dispatch(&mut db, cmd("confirm", v), true).await.is_err());
        invoke!("confirm");
        assert_eq!(load(&db).unwrap().active, staged);
        let confirmed_snapshot = load(&db).unwrap().snapshot;
        invoke!("update");
        invoke!("apply");
        let mut state = load(&db).unwrap();
        state.pending.as_mut().unwrap().until = 0;
        save(&mut db, &mut state, "test", "timeout").unwrap();
        recover(&mut db, false, false).await.unwrap();
        assert!(load(&db).unwrap().pending.is_none());
        assert_eq!(load(&db).unwrap().active, staged);
        assert_eq!(load(&db).unwrap().snapshot, confirmed_snapshot);
        assert_eq!(current(DEFAULT_TABLE).await.unwrap(), confirmed_snapshot);
        assert_eq!(invoke!("state")["sync"], "ok");
        invoke!("update");
        invoke!("revert");
        invoke!("confirm");
        assert_eq!(load(&db).unwrap().active, Some(Policy::initial(None, 8443)));
        assert!(load(&db).unwrap().staged.is_none());
        assert!(!load(&db).unwrap().can_revert);
        nft(&["delete", "table", "inet", "runfw"], vec![])
            .await
            .unwrap();
        assert_eq!(invoke!("state")["sync"], "drift");
        recover(&mut db, true, false).await.unwrap();
        assert_eq!(invoke!("state")["sync"], "ok");
        invoke!("update");
        invoke!("apply");
        invoke!("cancel");
        assert_eq!(invoke!("state")["sync"], "ok");
        nft(&["add", "chain", "inet", "runfw", "external"], vec![])
            .await
            .unwrap();
        let version = load(&db).unwrap().version;
        assert!(
            dispatch(&mut db, cmd("apply", version), true)
                .await
                .is_err()
        );
        assert_eq!(invoke!("state")["sync"], "drift");
        assert!(
            invoke!("monitor")["tables"]
                .as_array()
                .unwrap()
                .iter()
                .any(|row| row["table"]["name"] == "other")
        );

        // A fresh database replaces the existing RunFW table after review.
        let original = current(DEFAULT_TABLE).await.unwrap();
        nft(&["add", "table", "ip", "legacy"], vec![]).await.unwrap();
        nft(&["add", "chain", "ip", "legacy", "input",
            "{ type filter hook input priority 0; policy accept; }"], vec![]).await.unwrap();
        nft(&["add", "rule", "ip", "legacy", "input", "tcp", "dport", "22", "counter", "accept"],
            vec![]).await.unwrap();
        let mut fresh = open(Path::new(":memory:")).unwrap();
        recover(&mut fresh, true, false).await.unwrap();
        let mut setup = cmd("initial_policy", 0);
        setup.listen = listen(8443);
        dispatch(&mut fresh, setup, true).await.unwrap();
        let status = dispatch(&mut fresh, cmd("state", 0), true).await.unwrap();
        assert_eq!(status["sync"], "ok");
        assert_eq!(status["managed_table"], DEFAULT_TABLE);
        assert_eq!(status["initial_import"], true);
        let discovery = &status["external"];
        assert!(has_table(rows(discovery).unwrap(), DEFAULT_TABLE));
        assert_eq!(discovery["runfw_tables"], json!([DEFAULT_TABLE]));

        let native_rules = rows(discovery).unwrap();
        assert!(!native_rules.iter().any(|row| ownership_chain(&row["chain"])));
        assert!(native_rules.iter().any(|row| row["chain"]["name"] == "external"));
        let ssh_index = native_rules.iter().position(|row| row["rule"]["table"] == "legacy").unwrap();
        let mut update = cmd("update", load(&fresh).unwrap().version);
        let mut draft = load(&fresh).unwrap().staged.unwrap();
        let ssh = discovery["candidates"][ssh_index.to_string()].clone();
        assert_eq!(ssh["family"], "ip");
        assert_eq!(ssh["service"]["value"], "22");
        draft.rules.insert(0, serde_json::from_value(ssh).unwrap());
        update.policy = Some(draft.clone());
        dispatch(&mut fresh, update, true).await.unwrap();
        let saved = dispatch(&mut fresh, cmd("state", 0), true).await.unwrap();
        assert_eq!(saved["initial_import"], false);

        let mut apply = cmd("apply", load(&fresh).unwrap().version);
        dispatch(&mut fresh, apply.clone(), true).await.unwrap();
        assert!(current(ALTERNATE_TABLE).await.unwrap().is_none());
        assert_ne!(current(DEFAULT_TABLE).await.unwrap(), original);
        let cancel = cmd("cancel", load(&fresh).unwrap().version);
        dispatch(&mut fresh, cancel, true).await.unwrap();
        assert_eq!(current(DEFAULT_TABLE).await.unwrap(), original);

        apply.version = load(&fresh).unwrap().version;
        dispatch(&mut fresh, apply, true).await.unwrap();
        let mut confirm = cmd("confirm", load(&fresh).unwrap().version);
        confirm.peer = "b".into();
        dispatch(&mut fresh, confirm, true).await.unwrap();
        let confirmed = dispatch(&mut fresh, cmd("state", 0), true).await.unwrap();
        assert!(confirmed["external"].is_null());
        let inventory = dispatch(&mut fresh, cmd("external_policy", 0), true).await.unwrap();
        let inventory_rows = rows(&inventory).unwrap();
        assert!(has_table(inventory_rows, DEFAULT_TABLE));
        assert!(!has_table(inventory_rows, ALTERNATE_TABLE));
        assert!(inventory_rows.iter().any(|row| row["rule"]["table"] == DEFAULT_TABLE));
        assert!(inventory_rows.iter().any(|row| row["rule"]["table"] == "legacy"));
        assert_eq!(confirmed["active"], json!(draft));
        assert_eq!(confirmed["managed_table"], DEFAULT_TABLE);
        nft(&["delete", "table", "inet", DEFAULT_TABLE], vec![]).await.unwrap();
        recover(&mut fresh, true, false).await.unwrap();
        assert!(current(DEFAULT_TABLE).await.unwrap().is_some());
        assert_ne!(current(DEFAULT_TABLE).await.unwrap(), original);
    }
}
