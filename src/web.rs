use crate::{
    Result,
    auth::{self, Auth},
    engine::{self, Listen},
    ensure, now, tls,
};
use axum::{
    Extension, Json, Router,
    extract::{ConnectInfo, DefaultBodyLimit, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_server::tls_rustls::RustlsConfig;
use rusqlite::OptionalExtension;
use serde_json::{Value, json};
use std::{
    net::{IpAddr, SocketAddr, TcpListener},
    path::PathBuf,
    sync::Arc,
    time::Duration,
};
use tokio::sync::{Mutex, Semaphore, watch};

impl Listen {
    fn bind(&self) -> Result<Vec<TcpListener>> {
        ensure(self.port >= 1024, "Elige un puerto entre 1024 y 65535")?;
        let ips: Vec<IpAddr> = if self.ip == "*" {
            vec!["0.0.0.0".parse()?, "::".parse()?]
        } else {
            vec![self.ip.parse()?]
        };
        let mut listeners = vec![];
        for ip in ips {
            let addr = SocketAddr::new(ip, self.port);
            let sock = match socket2::Socket::new(
                socket2::Domain::for_address(addr),
                socket2::Type::STREAM,
                None,
            ) {
                Err(e) if ip.is_ipv6() && self.ip == "*" && e.raw_os_error() == Some(97) => {
                    continue;
                }
                other => other?,
            };
            sock.set_reuse_address(true)?;
            if ip.is_ipv6() {
                sock.set_only_v6(true)?;
            }
            sock.bind(&addr.into())?;
            sock.listen(128)?;
            sock.set_nonblocking(true)?;
            listeners.push(sock.into());
        }
        Ok(listeners)
    }
}

async fn policy_command(
    dir: &std::path::Path,
    socket: Option<&std::path::Path>,
    command: engine::Command,
) -> Result<Value> {
    match socket {
        Some(path) => engine::call(path, command).await,
        None => engine::local(&dir.join("editor.db"), command).await,
    }
}

async fn rollback_listen(
    dir: &std::path::Path,
    socket: Option<&std::path::Path>,
) -> Result<Option<Listen>> {
    let response = policy_command(
        dir,
        socket,
        engine::Command {
            op: "rollback_listen".into(),
            ..Default::default()
        },
    )
    .await?;
    Ok(serde_json::from_value(response["listen"].clone())?)
}

struct Bindings {
    confirmed: Listen,
    trial: Option<(Listen, u64)>,
}
#[derive(Clone)]
struct Client {
    peer: SocketAddr,
    connected: std::time::Instant,
}
impl axum::extract::connect_info::Connected<SocketAddr> for Client {
    fn connect_info(peer: SocketAddr) -> Self {
        Self {
            peer,
            connected: std::time::Instant::now(),
        }
    }
}

struct App {
    min_connection: Mutex<std::time::Instant>,
    auth: Mutex<Auth>,
    tls: RustlsConfig,
    fp: Mutex<String>,
    dir: PathBuf,
    socket: Option<PathBuf>,
    bindings: Mutex<Bindings>,
    rebind: watch::Sender<Listen>,
    jobs: Semaphore,
    serial: Mutex<()>,
    crypto: Semaphore,
}
type Shared = Arc<App>;
const COOKIE: &str = "__Host-runfw";
fn val<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap_or_default()
}
fn header_value<'a>(h: &'a HeaderMap, key: &str) -> &'a str {
    h.get(key).and_then(|v| v.to_str().ok()).unwrap_or_default()
}

fn system_hostname() -> Option<String> {
    std::fs::read_to_string("/proc/sys/kernel/hostname")
        .ok()
        .map(|name| name.trim().to_owned())
        .filter(|name| !name.is_empty())
}

async fn api(
    State(app): State<Shared>,
    Extension(bound): Extension<Listen>,
    ConnectInfo(client): ConnectInfo<Client>,
    headers: HeaderMap,
    Json(v): Json<Value>,
) -> Response {
    match request(&app, &bound, client, headers, v).await {
        Ok(r) => r,
        Err(e) => {
            let msg = e.to_string();
            let status = if msg == "Sesión caducada" {
                StatusCode::UNAUTHORIZED
            } else {
                StatusCode::BAD_REQUEST
            };
            (status, Json(json!({"error":msg}))).into_response()
        }
    }
}

async fn request(
    app: &App,
    bound: &Listen,
    client: Client,
    h: HeaderMap,
    v: Value,
) -> Result<Response> {
    let peer = client.peer;
    let _job = app.jobs.try_acquire().map_err(|_| "Servidor ocupado")?;
    let origin = header_value(&h, "origin");
    let host = header_value(&h, "host");
    ensure(
        !host.is_empty()
            && origin == format!("https://{host}")
            && header_value(&h, "x-runfw") == "1",
        "Origen inválido",
    )?;
    ensure(
        &*app.rebind.borrow() == bound,
        "Se ha cambiado la dirección de administración",
    )?;
    let sid = header_value(&h, "cookie")
        .split(';')
        .filter_map(|s| s.trim().split_once('='))
        .find(|(k, _)| *k == COOKIE)
        .map(|(_, v)| v)
        .unwrap_or_default();
    let op = val(&v, "op");
    let name = val(&v, "name");
    let pass = val(&v, "password");
    let mut a = app.auth.lock().await;
    if op == "me" {
        let user = a.session(sid).ok();
        let profile = if let Some(user) = user {
            json!({"name":user.name,"role":user.role,"csrf":user.csrf,
                "preferences":a.preferences(&user.name)?,"language":a.language(&user.name)?})
        } else {
            Value::Null
        };
        return Ok(Json(json!({"setup":a.setup,"user":profile,"hostname":system_hostname()})).into_response());
    }
    if matches!(op, "setup" | "login") {
        ensure(
            name.len() <= 40 && pass.len() <= 1024,
            "Credenciales incorrectas",
        )?;
        a.limit(peer.ip())?;
        let _slot = app.crypto.try_acquire().map_err(|_| "Servidor ocupado")?;
        let role = if op == "setup" {
            a.check_code(val(&v, "code"))?;
            let language = match v.get("language") {
                Some(language) => language.as_str().ok_or("Idioma no compatible")?,
                None => "es",
            };
            Auth::validate_language(language)?;
            ensure(pass == val(&v, "repeat"), "Las contraseñas no coinciden")?;
            drop(a);
            let hash = auth::hash(pass.into()).await?;
            a = app.auth.lock().await;
            a.check_code(val(&v, "code"))?;
            Auth::validate_name(name)?;
            let _lock = app.serial.lock().await;
            policy_command(
                &app.dir,
                app.socket.as_deref(),
                engine::Command {
                    op: "initial_policy".into(),
                    actor: name.into(),
                    listen: Some(bound.clone()),
                    ..Default::default()
                },
            )
            .await?;
            a.add(name, "admin", hash, language)?;
            let _ = std::fs::remove_file(app.dir.join("activation"));
            "admin".to_owned()
        } else {
            let creds = a.credentials(name)?;
            drop(a);
            let Some((hash, role)) = creds else {
                let _ = auth::hash("Credenciales-Temporales".into()).await;
                return Err("Credenciales incorrectas".into());
            };
            auth::verify(pass.into(), hash.clone()).await?;
            a = app.auth.lock().await;
            ensure(
                a.credentials(name)? == Some((hash, role.clone())),
                "Credenciales incorrectas",
            )?;
            role
        };
        a.logout(sid);
        let id = a.login(name.to_owned(), role)?;
        let cookie =
            format!("{COOKIE}={id}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800");
        return Ok(([(header::SET_COOKIE, cookie)], Json(json!({}))).into_response());
    }
    let user = a.session(sid)?;
    ensure(
        header_value(&h, "x-csrf-token") == user.csrf && user.allows(op),
        "Permiso denegado",
    )?;
    if op == "preferences" {
        let prefs = &v["preferences"];
        a.save_preferences(&user.name, prefs)?;
        return Ok(Json(json!({})).into_response());
    }
    if op == "language" {
        a.save_language(&user.name, val(&v, "language"))?;
        return Ok(Json(json!({})).into_response());
    }
    if op == "logout" {
        a.logout(sid);
        return Ok((
            [(
                header::SET_COOKIE,
                "__Host-runfw=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0",
            )],
            Json(json!({})),
        )
            .into_response());
    }
    drop(a);
    let response = match op {
        "settings" => {
            let b = app.bindings.lock().await;
            json!({"listen":bound,"trial":b.trial.as_ref().map(|t|t.1),"fingerprint":*app.fp.lock().await,"users":app.auth.lock().await.list()?})
        }
        "add_user" => {
            let _slot = app.crypto.try_acquire().map_err(|_| "Servidor ocupado")?;
            ensure(pass == val(&v, "repeat"), "Las contraseñas no coinciden")?;
            let hash = auth::hash(pass.into()).await?;
            app.auth.lock().await.add(name, val(&v, "role"), hash, "es")?;
            json!({})
        }
        "remove_user" => {
            app.auth.lock().await.remove(&user.name, name)?;
            json!({})
        }
        "certificate" => {
            let pem = format!("{}\n{}", val(&v, "cert"), val(&v, "key"));
            ensure(pem.len() < 65536, "Certificado demasiado grande")?;
            let mut fp = app.fp.lock().await;
            let (cfg, new_fp) = tls::parse(pem.as_bytes(), true)?;
            tls::write(&app.dir.join("https.pem"), pem.as_bytes())?;
            app.tls.reload_from_config(cfg);
            *fp = new_fp;
            json!({})
        }
        "listen" => {
            let target: Listen = serde_json::from_value(v["listen"].clone())?;
            let mut b = app.bindings.lock().await;
            ensure(
                b.trial.is_none() && target != b.confirmed,
                "Ya configurado o cambio en curso",
            )?;
            if target.port != b.confirmed.port {
                target.bind()?;
            }
            let _lock = app.serial.lock().await;
            let result = policy_command(
                &app.dir,
                app.socket.as_deref(),
                engine::Command {
                    op: "begin_listen".into(),
                    actor: user.name,
                    listen: Some(target.clone()),
                    ..Default::default()
                },
            )
            .await?;
            let until = result["until"]
                .as_u64()
                .ok_or("Falta el plazo del cambio de escucha")?;
            b.trial = Some((target.clone(), until));
            app.rebind.send_replace(target);
            json!({"until":until})
        }
        "confirm_listen" => {
            let mut b = app.bindings.lock().await;
            ensure(
                b.trial
                    .as_ref()
                    .is_some_and(|(t, until)| t == bound && *until > now()),
                "Accede mediante la nueva dirección",
            )?;
            let _lock = app.serial.lock().await;
            policy_command(
                &app.dir,
                app.socket.as_deref(),
                engine::Command {
                    op: "confirm_listen".into(),
                    actor: user.name,
                    listen: Some(bound.clone()),
                    ..Default::default()
                },
            )
            .await?;
            b.confirmed = bound.clone();
            b.trial = None;
            json!({})
        }
        "logs" => {
            let query = if let Some(query) = v.get("query") {
                serde_json::from_value::<crate::journal::Query>(query.clone())?
            } else {
                crate::journal::Query::default()
            };
            query.validate()?;
            if app.socket.is_some() {
                crate::journal::read(&query).await?
            } else {
                crate::journal::logs(&query).await?
            }
        }
        "dashboard" | "monitor" | "state" | "interfaces" | "external_policy" | "preview" | "update" | "discard" | "apply" | "revert" | "confirm"
        | "cancel" | "history" => {
            let _lock = app.serial.lock().await;
            let is_install = matches!(op, "apply" | "revert");
            if op == "confirm" {
                ensure(
                    client.connected > *app.min_connection.lock().await,
                    "Abre una conexión HTTPS nueva para confirmar",
                )?;
            }
            let mut c: engine::Command = serde_json::from_value(v)?;
            c.actor = user.name;
            c.peer = peer.to_string();
            let result = policy_command(&app.dir, app.socket.as_deref(), c).await?;
            if is_install {
                *app.min_connection.lock().await = std::time::Instant::now();
            }
            result
        }
        _ => return Err("Operación desconocida".into()),
    };
    if response.get("pending").is_some_and(Value::is_object) {
        Ok(([(header::CONNECTION, "close")], Json(response)).into_response())
    } else {
        Ok(Json(response).into_response())
    }
}

fn router(app: Shared, bound: Listen) -> Router {
    Router::new()
    .route("/",get(||async{axum::response::Html(include_str!("../web/index.html"))}))
    .route("/app.js",get(||async{([(header::CONTENT_TYPE,"text/javascript; charset=utf-8")],include_str!("../web/app.js"))}))
    .route("/i18n.js",get(||async{([(header::CONTENT_TYPE,"text/javascript; charset=utf-8")],include_str!("../web/i18n.js"))}))
    .route("/app.css",get(||async{([(header::CONTENT_TYPE,"text/css")],include_str!("../web/app.css"))}))
    .route("/api",post(api)).layer(DefaultBodyLimit::max(524288))
    .layer(Extension(bound))
    .layer(axum::middleware::map_response(|mut r:Response|async move{
        for (k,v) in [("cache-control","no-store"),("x-content-type-options","nosniff"),("referrer-policy","no-referrer"),("content-security-policy","default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")]{r.headers_mut().insert(k,v.parse().unwrap());}
        r
    })).with_state(app)
}

pub async fn serve(dir: PathBuf, socket: Option<PathBuf>) -> Result<()> {
    let (cfg, fp) = tls::load(&dir)?;
    eprintln!("SHA-256: {fp}");
    let tls = RustlsConfig::from_config(cfg);
    let auth = Auth::new(&dir)?;
    let saved: Option<String> = auth
        .db
        .query_row("SELECT value FROM settings WHERE key='listen'", [], |r| {
            r.get(0)
        })
        .optional()?;
    let confirmed = match (rollback_listen(&dir, socket.as_deref()).await?, saved) {
        (Some(listen), _) => listen,
        (None, Some(s)) => serde_json::from_str(&s)?,
        (None, None) => Listen {
            ip: if socket.is_some() { "*" } else { "127.0.0.1" }.into(),
            port: 8443,
        },
    };
    if !auth.setup {
        policy_command(
            &dir,
            socket.as_deref(),
            engine::Command {
                op: "initial_policy".into(),
                actor: "system".into(),
                listen: Some(confirmed.clone()),
                ..Default::default()
            },
        )
        .await?;
    }
    let (rebind, mut changes) = watch::channel(confirmed.clone());
    let app = Arc::new(App {
        min_connection: Mutex::new(std::time::Instant::now()),
        auth: Mutex::new(auth),
        tls,
        fp: Mutex::new(fp),
        dir,
        socket,
        bindings: Mutex::new(Bindings {
            confirmed,
            trial: None,
        }),
        rebind,
        jobs: Semaphore::new(16),
        serial: Mutex::new(()),
        crypto: Semaphore::new(2),
    });
    let timer = app.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            let mut b = timer.bindings.lock().await;
            if b.trial.as_ref().is_some_and(|(_, until)| *until <= now()) {
                let _lock = timer.serial.lock().await;
                match rollback_listen(&timer.dir, timer.socket.as_deref()).await {
                    Ok(confirmed) => {
                        if let Some(confirmed) = confirmed {
                            b.confirmed = confirmed;
                        }
                        b.trial = None;
                        let confirmed = b.confirmed.clone();
                        timer.rebind.send_if_modified(|current| {
                            if *current == confirmed {
                                return false;
                            }
                            *current = confirmed;
                            true
                        });
                    }
                    Err(e) => eprintln!("Restauración de escucha pendiente: {e}"),
                }
            }
        }
    });
    loop {
        let target = changes.borrow_and_update().clone();
        let sockets = match target.bind() {
            Ok(s) => s,
            Err(e) => {
                let mut b = app.bindings.lock().await;
                if b.trial.is_none() {
                    return Err(e);
                }
                eprintln!("No se pudo cambiar el puerto: {e}");
                let _lock = app.serial.lock().await;
                match rollback_listen(&app.dir, app.socket.as_deref()).await {
                    Ok(_) => b.trial = None,
                    Err(e) => eprintln!("Restauración de escucha pendiente: {e}"),
                }
                app.rebind.send_replace(b.confirmed.clone());
                continue;
            }
        };
        let handle = axum_server::Handle::new();
        let mut tasks = tokio::task::JoinSet::new();
        for sock in sockets {
            eprintln!("HTTPS en {}", sock.local_addr()?);
            let svc =
                router(app.clone(), target.clone()).into_make_service_with_connect_info::<Client>();
            let server =
                axum_server::from_tcp_rustls(sock, app.tls.clone())?.handle(handle.clone());
            tasks.spawn(server.serve(svc));
        }
        tokio::select! {
            _=changes.changed()=>{},
            _=tasks.join_next()=>return Err("Escucha HTTPS interrumpida".into())
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
        handle.shutdown();
        while tasks.join_next().await.is_some() {}
    }
}
