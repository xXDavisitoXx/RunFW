use crate::{
    Result, ensure, now,
    policy::{Policy, delete_table},
    token,
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{os::unix::fs::PermissionsExt, path::Path, process::Stdio, time::Duration};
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
}

#[derive(Default, Serialize, Deserialize, Clone)]
struct State {
    version: u64,
    staged: Option<Policy>,
    active: Option<Policy>,
    previous: Option<Policy>,
    can_revert: bool,
    snapshot: Option<Value>,
    pending: Option<Pending>,
}

#[derive(Serialize, Deserialize, Clone)]
struct Pending {
    next: Option<Policy>,
    tag: String,
    until: u64,
    peer: String,
    snapshot: Option<Value>,
    reverting: bool,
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
    Ok(match s {
        Some(s) => serde_json::from_str(&s)?,
        None => State::default(),
    })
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

async fn nft(args: &[&str], data: Vec<u8>) -> Result<Value> {
    let bin = ["/usr/sbin/nft", "/usr/bin/nft", "/sbin/nft"]
        .into_iter()
        .find(|p| Path::new(p).is_file())
        .ok_or("nft no encontrado")?;
    let buf = output(bin, args, data).await?;
    Ok(if buf.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&buf)?
    })
}

async fn current() -> Result<Option<Value>> {
    let tables = nft(&["-j", "list", "tables"], vec![]).await?;
    let present = tables["nftables"]
        .as_array()
        .ok_or("Respuesta nft inválida")?
        .iter()
        .any(|t| t["table"]["family"] == "inet" && t["table"]["name"] == "runfw");
    if !present {
        return Ok(None);
    }
    let mut list = nft(&["-s", "-j", "list", "table", "inet", "runfw"], vec![]).await?;
    let rows = list["nftables"]
        .as_array_mut()
        .ok_or("Respuesta nft inválida")?;
    rows.retain(|row| row.get("metainfo").is_none());
    ensure(
        rows.first().is_some_and(|r| r["table"]["name"] == "runfw"),
        "Tabla desconocida",
    )?;
    Ok(Some(list))
}

fn batch(next: &Option<Policy>, exists: bool, tag: &str) -> Result<Value> {
    match next {
        Some(p) => {
            let mut v = p.compile(exists)?;
            // An unhooked chain marks ownership even on nft builds without table comments.
            v["nftables"]
                .as_array_mut()
                .ok_or("Lote inválido")?
                .push(json!({"add":{"chain":{"family":"inet","table":"runfw","name":tag}}}));
            Ok(v)
        }
        None => Ok(json!({"nftables":if exists{vec![delete_table()]}else{vec![]}})),
    }
}

async fn install(
    next: &Option<Policy>,
    expected: &Option<Value>,
    tag: &str,
) -> Result<Option<Value>> {
    let data = serde_json::to_vec(&batch(next, expected.is_some(), tag)?)?;
    nft(&["-j", "-c", "-f", "-"], data.clone()).await?;
    ensure(&current().await? == expected, "Cambios externos detectados")?;
    nft(&["-j", "-f", "-"], data).await?;
    let actual = current().await?;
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
    let actual = current().await?;
    if actual != s.snapshot {
        let own_trial = s
            .pending
            .as_ref()
            .is_some_and(|p| owned(&actual, &p.next, &p.tag));
        let recovery_tag = format!("runfw-restore-{}", s.version);
        if owned(&actual, &s.active, &recovery_tag) {
            s.snapshot = actual;
        } else {
            ensure(
                own_trial || (boot && actual.is_none()),
                "Conflicto al recuperar la tabla. Revisión local necesaria",
            )?;
            s.snapshot = install(&s.active, &actual, &recovery_tag).await?;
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

async fn dispatch(db: &mut Connection, c: Command, live: bool) -> Result<Value> {
    let mut s = load(db)?;
    if c.op == "monitor" {
        ensure(live, "Solo disponible con el motor conectado")?;
        let tables = nft(&["-j", "list", "tables"], vec![]).await?;
        let table = if s
            .pending
            .as_ref()
            .map_or_else(|| s.active.is_some(), |p| p.next.is_some())
        {
            nft(&["-j", "list", "table", "inet", "runfw"], vec![]).await?
        } else {
            Value::Null
        };
        return Ok(json!({"tables":tables["nftables"],"table":table["nftables"]}));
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
    if c.op == "state" {
        let sync = if live {
            match current().await {
                Ok(actual)
                    if &actual
                        == s.pending
                            .as_ref()
                            .map(|p| &p.snapshot)
                            .unwrap_or(&s.snapshot) =>
                {
                    "ok"
                }
                Ok(_) => "drift",
                Err(_) => "error",
            }
        } else {
            "editor"
        };
        return Ok(
            json!({"version":s.version,"active":s.active,"staged":s.staged,"previous":s.previous,
            "can_revert":s.can_revert,"pending":s.pending.as_ref().map(|p|json!({"next":p.next,"until":p.until,"reverting":p.reverting})),"sync":sync,"now":now()}),
        );
    }
    if c.op == "preview" {
        return c
            .policy
            .ok_or("Falta política")?
            .compile(s.active.is_some());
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
                && current().await? == trial.snapshot
                && now() < trial.until,
            "Estado cambiado o plazo vencido",
        )?;
        s.previous = s.active.take();
        s.can_revert = true;
        s.active = trial.next;
        s.snapshot = trial.snapshot;
        s.staged = None;
    } else {
        match c.op.as_str() {
            "update" => {
                let p = c.policy.ok_or("Falta la política")?;
                let data = serde_json::to_vec(&p.compile(s.active.is_some())?)?;
                if live {
                    nft(&["-j", "-c", "-f", "-"], data).await?;
                }
                s.staged = Some(p);
            }
            "discard" => s.staged = None,
            "apply" | "revert" => {
                ensure(live, "Solo edición. El motor de sistema no está conectado")?;
                let reverting = c.op == "revert";
                let next = if reverting {
                    ensure(
                        s.can_revert && s.staged.is_none(),
                        "Descarta los cambios antes de revertir",
                    )?;
                    s.previous.clone()
                } else {
                    Some(s.staged.clone().ok_or("Primero pulsa Update")?)
                };
                ensure(
                    current().await? == s.snapshot,
                    "Cambios externos detectados",
                )?;
                let tag = format!("runfw-{}", token());
                s.pending = Some(Pending {
                    next: next.clone(),
                    tag: tag.clone(),
                    until: now() + 120,
                    peer: c.peer,
                    snapshot: None,
                    reverting,
                });
                save(db, &mut s, &c.actor, "prepare")?;
                let actual = match install(&next, &s.snapshot, &tag).await {
                    Ok(v) => v,
                    Err(e) => {
                        recover(db, false, true).await?;
                        return Err(e);
                    }
                };
                if let Some(p) = s.pending.as_mut() {
                    p.snapshot = actual;
                }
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
    let mut deadline = None;
    let mut timer = tokio::time::interval(Duration::from_secs(1));
    loop {
        tokio::select! {biased;
            _=timer.tick()=>{
                if deadline.is_some_and(|t|tokio::time::Instant::now()>=t){
                    match recover(&mut db,false,true).await{
                        Ok(())=>deadline=None,
                        Err(e)=>eprintln!("Recuperación pendiente: {e}"),
                    }
                }
            },
            conn=listener.accept()=>{
                let (mut stream,_)=conn?;
                let Ok(Ok(data))=timeout(Duration::from_secs(2),read_frame(&mut stream,600_000)).await else{continue};
                let Ok(cmd)=serde_json::from_slice::<Command>(&data) else{continue};
                let transition=matches!(cmd.op.as_str(),"apply"|"revert"|"confirm"|"cancel");
                let started=tokio::time::Instant::now();
                let reply=match dispatch(&mut db,cmd,true).await{
                    Ok(v)=>json!({"result":v}),Err(e)=>json!({"error":e.to_string()})
                };
                if transition {
                    match load(&db)?.pending {
                        None=>deadline=None,
                        Some(_) if deadline.is_none()=>deadline=Some(started+Duration::from_secs(120)),
                        _=>{}
                    }
                }
                let _=timeout(Duration::from_secs(2),write_frame(&mut stream,&serde_json::to_vec(&reply)?)).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample() -> Policy {
        let rules=[("input","accept","lan","web",""),("forward","drop","","",""),("output","reject","","",""),("prerouting","dnat","lan","","192.0.2.2"),("postrouting","masquerade","","",""),("postrouting","snat","lan","","192.0.2.3"),("input","accept","v6","","")].into_iter().enumerate().map(|(i,(hook,action,src,service,target))|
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
        }
    }

    #[tokio::test]
    async fn staged_edits_are_versioned() {
        let mut db = open(Path::new(":memory:")).unwrap();
        dispatch(&mut db, cmd("update", 0), false).await.unwrap();
        assert_eq!(load(&db).unwrap().staged, Some(sample()));
        assert!(dispatch(&mut db, cmd("discard", 0), false).await.is_err());
        assert!(dispatch(&mut db, cmd("apply", 1), false).await.is_err());
        dispatch(&mut db, cmd("discard", 1), false).await.unwrap();
        assert!(load(&db).unwrap().staged.is_none());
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
        assert!(current().await.unwrap().is_none());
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
        invoke!("update");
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
        assert_eq!(load(&db).unwrap().active, Some(sample()));
        invoke!("update");
        invoke!("apply");
        let mut state = load(&db).unwrap();
        state.pending.as_mut().unwrap().until = 0;
        save(&mut db, &mut state, "test", "timeout").unwrap();
        recover(&mut db, false, false).await.unwrap();
        assert_eq!(invoke!("state")["sync"], "ok");
        invoke!("discard");
        invoke!("revert");
        invoke!("confirm");
        assert!(current().await.unwrap().is_none());
        invoke!("revert");
        invoke!("confirm");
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
    }
}
