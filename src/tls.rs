use crate::{Result, ensure, token};
use rcgen::{CertificateParams, KeyPair};
use rustls::{
    ServerConfig,
    pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject},
};
use std::{
    fs::{self, OpenOptions},
    io::Write,
    os::unix::fs::OpenOptionsExt,
    path::Path,
    sync::Arc,
};
use time::{Duration, OffsetDateTime};

pub fn write(path: &Path, data: &[u8]) -> Result<()> {
    let tmp = path.with_extension(token());
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&tmp)?;
    file.write_all(data)?;
    file.sync_all()?;
    fs::rename(tmp, path)?;
    fs::File::open(path.parent().ok_or("Ruta inválida")?)?.sync_all()?;
    Ok(())
}

pub fn load(dir: &Path) -> Result<(Arc<ServerConfig>, String)> {
    let path = dir.join("https.pem");
    if !path.try_exists()? {
        let mut names = vec!["localhost".to_string(), "127.0.0.1".into(), "::1".into()];
        if let Ok(extra) = std::env::var("RUNFW_SAN") {
            names.extend(extra.split(',').map(|s| s.trim().to_owned()));
        }
        let mut p = CertificateParams::new(names)?;
        p.not_before = OffsetDateTime::now_utc() - Duration::minutes(5);
        p.not_after = OffsetDateTime::now_utc() + Duration::days(365);
        let key = KeyPair::generate()?;
        let pem = p.self_signed(&key)?.pem() + &key.serialize_pem();
        write(&path, pem.as_bytes())?;
    }
    parse(&fs::read(path)?, false)
}

pub fn parse(pem: &[u8], import: bool) -> Result<(Arc<ServerConfig>, String)> {
    let chain = CertificateDer::pem_slice_iter(pem).collect::<std::result::Result<Vec<_>, _>>()?;
    let leaf = chain.first().ok_or("Falta certificado")?;
    let key = PrivateKeyDer::from_pem_slice(pem)?;
    let (_, cert) =
        x509_parser::parse_x509_certificate(leaf).map_err(|_| "Certificado inválido")?;
    if import {
        ensure(
            cert.validity().is_valid() && !cert.is_ca(),
            "Certificado caducado o no apto para servidor",
        )?;
        ensure(
            cert.subject_alternative_name()?.is_some(),
            "Se requiere SAN",
        )?;
        if let Some(eku) = cert.extended_key_usage()? {
            ensure(
                eku.value.server_auth || eku.value.any,
                "Uso TLS de servidor no permitido",
            )?;
        }
    }
    let fp = ring::digest::digest(&ring::digest::SHA256, leaf)
        .as_ref()
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(":");
    #[allow(
        deprecated,
        reason = "ring is the selected TLS provider without post-quantum groups"
    )]
    let mut server =
        ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
            .with_safe_default_protocol_versions()?
            .with_no_client_auth()
            .with_single_cert(chain, key)?;
    server.alpn_protocols = vec![b"http/1.1".to_vec()];
    Ok((Arc::new(server), fp))
}
