#![forbid(unsafe_code)]
mod auth;
mod engine;
mod journal;
mod policy;
mod tls;
mod web;

use rand::{RngCore, rngs::OsRng};
use std::{
    os::unix::fs::{DirBuilderExt, PermissionsExt},
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
fn ensure(ok: bool, msg: &'static str) -> Result<()> {
    if ok { Ok(()) } else { Err(msg.into()) }
}
fn token() -> String {
    let mut bytes = [0u8; 24];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

#[tokio::main(worker_threads = 2)]
async fn main() -> Result<()> {
    let mode = std::env::args().nth(1).unwrap_or("editor".into());
    if mode == "cleanup" {
        return engine::cleanup().await;
    }
    if mode == "journal" {
        return journal::serve().await;
    }
    let dir = PathBuf::from(std::env::var_os("RUNFW_DIR").unwrap_or_else(|| ".runfw".into()));
    let socket = PathBuf::from(
        std::env::var_os("RUNFW_SOCKET").unwrap_or_else(|| "/run/runfw/engine.sock".into()),
    );
    std::fs::DirBuilder::new()
        .mode(0o700)
        .recursive(true)
        .create(&dir)?;
    let st = dir.symlink_metadata()?;
    ensure(
        st.is_dir() && st.permissions().mode() & 0o077 == 0,
        "RUNFW_DIR debe ser un directorio privado (0700)",
    )?;
    let lock = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join(".lock"))?;
    lock.try_lock().map_err(|_| "Directorio de datos en uso")?;
    match mode.as_str() {
        "engine" | "restore" => engine::serve(&dir, &socket, mode == "restore").await,
        "editor" | "web" => web::serve(dir, if mode == "web" { Some(socket) } else { None }).await,
        _ => Err("Uso: runfw [editor|web|engine|restore|journal|cleanup]".into()),
    }
}
