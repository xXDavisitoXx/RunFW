use crate::{Result, engine, ensure};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{process::Stdio, time::Duration};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::UnixStream,
    process::Command,
    time::timeout,
};

const SOCKET: &str = "/run/runfw-journal/reader.sock";

// Only bounded timestamps and result counts cross the journal privilege boundary.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub since: Option<u64>,
    pub until: Option<u64>,
    pub limit: usize,
}

impl Default for Query {
    fn default() -> Self {
        Self {
            since: Some(crate::now().saturating_sub(86400)),
            until: None,
            limit: 200,
        }
    }
}

impl Query {
    pub fn validate(&self) -> Result<()> {
        ensure(
            (1..=500).contains(&self.limit),
            "El límite debe estar entre 1 y 500",
        )?;
        ensure(
            self.since
                .into_iter()
                .chain(self.until)
                .all(|t| t <= 253402300799),
            "Fecha inválida",
        )?;
        ensure(
            !matches!((self.since, self.until), (Some(a), Some(b)) if a > b),
            "El inicio debe ser anterior al final",
        )
    }
}

pub async fn serve() -> Result<()> {
    let listener = engine::bind(std::path::Path::new(SOCKET))?;
    loop {
        let (mut client, _) = listener.accept().await?;
        let mut buf = Vec::new();
        if !matches!(
            timeout(
                Duration::from_secs(2),
                (&mut client).take(4097).read_to_end(&mut buf)
            )
            .await,
            Ok(Ok(_))
        ) || buf.len() > 4096
        {
            continue;
        }
        let Ok(query) = serde_json::from_slice::<Query>(&buf) else {
            continue;
        };
        if query.validate().is_err() {
            continue;
        }
        if let Ok(rows) = logs(&query).await {
            let bytes = serde_json::to_vec(&rows)?;
            let _ = timeout(Duration::from_secs(2), client.write_all(&bytes)).await;
        }
    }
}

pub async fn read(query: &Query) -> Result<Value> {
    let mut buf = Vec::new();
    query.validate()?;
    let mut socket = UnixStream::connect(SOCKET).await?;
    socket.write_all(&serde_json::to_vec(query)?).await?;
    socket.shutdown().await?;
    let mut stream = socket.take(3_000_001);
    timeout(Duration::from_secs(12), stream.read_to_end(&mut buf)).await??;
    ensure(
        !buf.is_empty() && buf.len() <= 3_000_000,
        "No se pudo consultar el journal",
    )?;
    Ok(serde_json::from_slice(&buf)?)
}

pub async fn logs(query: &Query) -> Result<Value> {
    query.validate()?;
    let mut args = vec![
        "--no-pager".to_owned(),
        "-o".into(),
        "json".into(),
        "--output-fields=MESSAGE".into(),
        "--grep=^RunFW:".into(),
        "--reverse".into(),
        "-n".into(),
        query.limit.to_string(),
        "_TRANSPORT=kernel".into(),
    ];
    if let Some(since) = query.since {
        args.push(format!("--since=@{since}"));
    }
    if let Some(until) = query.until {
        args.push(format!("--until=@{until}"));
    }
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    let data = journal_output(&refs).await?;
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

async fn journal_output(args: &[&str]) -> Result<Vec<u8>> {
    timeout(Duration::from_secs(8), async {
        let mut child = Command::new("/usr/bin/journalctl")
            .env_clear()
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()?;
        let mut stdout = child.stdout.take().ok_or("stdout")?.take(4_194_305);
        let mut stderr = child.stderr.take().ok_or("stderr")?.take(4097);
        let mut data = Vec::new();
        let mut error = Vec::new();
        tokio::try_join!(stdout.read_to_end(&mut data), stderr.read_to_end(&mut error))?;
        ensure(data.len() <= 4_194_304, "Respuesta del journal demasiado grande")?;
        let status = child.wait().await?;
        // journalctl exits with 1 when --grep finds no entries in the selected interval.
        if status.code() == Some(1) && data.is_empty() && error.is_empty() {
            return Ok(data);
        }
        ensure(status.success(), "No se pudo consultar el journal")?;
        Ok(data)
    })
    .await?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn no_matching_entries_are_empty() {
        if !std::path::Path::new("/usr/bin/journalctl").exists()
            || !std::process::Command::new("/usr/bin/journalctl")
                .args(["--no-pager", "-q", "-n", "1"])
                .status()
                .is_ok_and(|status| status.success())
        {
            return;
        }
        let rows = journal_output(&[
            "--no-pager",
            "-o",
            "json",
            "--grep=^RunFW_TEST_NO_MATCH_8476bd03:",
            "-n",
            "1",
        ])
        .await
        .unwrap();
        assert!(rows.is_empty());
    }

    #[test]
    fn bounded_journal_query() {
        assert!(Query::default().validate().is_ok());
        assert!(
            Query {
                since: None,
                until: None,
                limit: 500
            }
            .validate()
            .is_ok()
        );
        for query in [
            Query {
                since: Some(20),
                until: Some(10),
                limit: 200,
            },
            Query {
                since: None,
                until: None,
                limit: 501,
            },
            Query {
                since: None,
                until: None,
                limit: 0,
            },
            Query {
                since: Some(u64::MAX),
                until: None,
                limit: 200,
            },
        ] {
            assert!(query.validate().is_err());
        }
        assert!(
            serde_json::from_str::<Query>(
                r#"{"since":null,"until":null,"limit":200,"grep":"other"}"#
            )
            .is_err()
        );
        assert!(
            serde_json::from_str::<Query>(r#"{"since":"--all","until":null,"limit":200}"#).is_err()
        );
    }
}
