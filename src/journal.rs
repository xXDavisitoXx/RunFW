use crate::{Result, engine, ensure};
use serde_json::{Value, json};
use std::time::Duration;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::UnixStream,
    time::timeout,
};

const SOCKET: &str = "/run/runfw-journal/reader.sock";

// The reader accepts no query arguments. The Web process cannot ask for arbitrary entries.
pub async fn serve() -> Result<()> {
    let listener = engine::bind(std::path::Path::new(SOCKET))?;
    loop {
        let (mut client, _) = listener.accept().await?;
        if let Ok(rows) = logs().await {
            let bytes = serde_json::to_vec(&rows)?;
            let _ = timeout(Duration::from_secs(2), client.write_all(&bytes)).await;
        }
    }
}

pub async fn read() -> Result<Value> {
    let mut buf = Vec::new();
    let mut stream = UnixStream::connect(SOCKET).await?.take(2_000_001);
    timeout(Duration::from_secs(12), stream.read_to_end(&mut buf)).await??;
    ensure(
        !buf.is_empty() && buf.len() <= 2_000_000,
        "No se pudo consultar el journal",
    )?;
    Ok(serde_json::from_slice(&buf)?)
}

pub async fn logs() -> Result<Value> {
    let data = engine::output(
        "/usr/bin/journalctl",
        &[
            "--no-pager",
            "-q",
            "-o",
            "json",
            "--output-fields=MESSAGE",
            "--grep=^RunFW:",
            "--since=-24h",
            "-n",
            "200",
            "_TRANSPORT=kernel",
        ],
        vec![],
    )
    .await?;
    let rows = data
        .split(|b| *b == b'\n')
        .filter_map(|line| {
            let v: Value = serde_json::from_slice(line).ok()?;
            let msg = v["MESSAGE"].as_str()?;
            if !msg.starts_with("RunFW:") || msg.len() > 4096 {
                return None;
            }
            Some(json!([v["__REALTIME_TIMESTAMP"], msg]))
        })
        .collect::<Vec<_>>();
    Ok(json!(rows))
}
