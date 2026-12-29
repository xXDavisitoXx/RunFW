use crate::{Result, ensure, now, tls, token};
use argon2::{
    Argon2, PasswordHasher, PasswordVerifier,
    password_hash::{PasswordHash, SaltString, rand_core::OsRng},
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use std::{
    collections::{HashMap, VecDeque},
    io::IsTerminal,
    net::IpAddr,
    path::Path,
};

#[derive(Clone)]
pub struct User {
    pub name: String,
    pub role: String,
    pub csrf: String,
    last: u64,
    created: u64,
}

impl User {
    pub fn allows(&self, op: &str) -> bool {
        match op {
            "dashboard" | "state" | "interfaces" | "external_policy" | "preview" | "me" | "logout" | "preferences" | "language" => true,
            "logs" | "history" => self.role != "viewer",
            "update" | "discard" => matches!(self.role.as_str(), "admin" | "operator" | "editor"),
            "apply" | "revert" | "confirm" | "cancel" => {
                matches!(self.role.as_str(), "admin" | "operator")
            }
            _ => self.role == "admin",
        }
    }
}

pub struct Auth {
    pub db: Connection,
    sessions: HashMap<String, User>,
    attempts: VecDeque<(IpAddr, u64)>,
    pub setup: bool,
    activation: String,
    expires: u64,
}

fn password_ok(s: &str) -> bool {
    (12..=256).contains(&s.chars().count())
        && s.chars().any(char::is_uppercase)
        && s.chars().any(char::is_lowercase)
        && s.chars()
            .any(|c| !c.is_alphanumeric() && !c.is_whitespace())
}

pub async fn hash(password: String) -> Result<String> {
    ensure(
        password_ok(&password),
        "Usa entre 12 y 256 caracteres, mayúscula, minúscula y un símbolo",
    )?;
    tokio::task::spawn_blocking(move || {
        Argon2::default()
            .hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
            .map(|h| h.to_string())
            .map_err(|_| "Error de contraseña".into())
    })
    .await?
}

pub async fn verify(password: String, hash: String) -> Result<()> {
    let valid = tokio::task::spawn_blocking(move || {
        PasswordHash::new(&hash).is_ok_and(|hash| {
            Argon2::default()
                .verify_password(password.as_bytes(), &hash)
                .is_ok()
        })
    })
    .await?;
    ensure(valid, "Credenciales incorrectas")
}

impl Auth {
    pub fn new(dir: &Path) -> Result<Self> {
        let db = Connection::open(dir.join("web.db"))?;
        db.execute_batch("CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY COLLATE NOCASE, hash TEXT NOT NULL,role TEXT NOT NULL,language TEXT NOT NULL DEFAULT 'es');
        CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);")?;
        let has_language: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('users') WHERE name='language')",
            [],
            |row| row.get(0),
        )?;
        if !has_language {
            db.execute(
                "ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'es'",
                [],
            )?;
        }
        let setup = !db.query_row("SELECT EXISTS(SELECT 1 FROM users)", [], |r| {
            r.get::<_, bool>(0)
        })?;
        let activation = token();
        if setup {
            tls::write(&dir.join("activation"), activation.as_bytes())?;
            if std::io::stderr().is_terminal() {
                eprintln!("Activación (15 min): {activation}");
            } else {
                eprintln!(
                    "Código de activación en {}/activation (15 min)",
                    dir.display()
                );
            }
        }
        Ok(Self {
            db,
            setup,
            activation,
            expires: now() + 900,
            sessions: HashMap::new(),
            attempts: VecDeque::new(),
        })
    }

    pub fn limit(&mut self, ip: IpAddr) -> Result<()> {
        self.attempts.retain(|(_, t)| t + 60 > now());
        ensure(
            self.attempts.len() < 30 && self.attempts.iter().filter(|(k, _)| *k == ip).count() < 8,
            "Espera un minuto antes de reintentar",
        )?;
        self.attempts.push_back((ip, now()));
        Ok(())
    }

    pub fn check_code(&self, code: &str) -> Result<()> {
        ensure(
            self.setup && self.expires > now() && code == self.activation,
            "Código incorrecto o caducado",
        )
    }

    pub fn validate_name(name: &str) -> Result<()> {
        ensure(
            (2..=40).contains(&name.len())
                && name
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"_.-".contains(&c)),
            "Usuario inválido",
        )
    }

    pub fn add(&mut self, name: &str, role: &str, hash: String, language: &str) -> Result<()> {
        Self::validate_name(name)?;
        Self::validate_language(language)?;
        ensure(
            matches!(role, "admin" | "operator" | "editor" | "auditor" | "viewer"),
            "Rol desconocido",
        )?;
        self.db
            .execute(
                "INSERT INTO users(name,hash,role,language) VALUES(?,?,?,?)",
                params![name, hash, role, language],
            )
            .map_err(|_| "No se pudo crear el usuario")?;
        self.setup = false;
        self.activation.clear();
        Ok(())
    }

    pub fn validate_language(language: &str) -> Result<()> {
        ensure(
            matches!(language, "es" | "en" | "fr" | "de"),
            "Idioma no compatible",
        )
    }

    pub fn language(&self, name: &str) -> Result<String> {
        Ok(self
            .db
            .query_row("SELECT language FROM users WHERE name=?", [name], |row| row.get(0))?)
    }

    pub fn save_language(&self, name: &str, language: &str) -> Result<()> {
        Self::validate_language(language)?;
        self.db.execute(
            "UPDATE users SET language=? WHERE name=?",
            params![language, name],
        )?;
        Ok(())
    }

    pub fn list(&self) -> Result<Value> {
        let mut stmt = self
            .db
            .prepare("SELECT name,role FROM users ORDER BY name")?;
        let rows = stmt.query_map([], |r| {
            Ok(json!([r.get::<_, String>(0)?, r.get::<_, String>(1)?]))
        })?;
        Ok(json!(rows.collect::<rusqlite::Result<Vec<_>>>()?))
    }

    pub fn remove(&mut self, actor: &str, name: &str) -> Result<()> {
        ensure(
            !actor.eq_ignore_ascii_case(name),
            "No puedes borrar tu propio usuario",
        )?;
        self.db.execute("DELETE FROM users WHERE name=?", [name])?;
        self.sessions
            .retain(|_, u| !u.name.eq_ignore_ascii_case(name));
        Ok(())
    }

    pub fn credentials(&self, name: &str) -> Result<Option<(String, String)>> {
        Ok(self
            .db
            .query_row("SELECT hash,role FROM users WHERE name=?", [name], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?)
    }

    pub fn preferences(&self, name: &str) -> Result<Value> {
        Ok(self.db.query_row("SELECT value FROM settings WHERE key=?", [format!("profile:{name}")], |row| row.get::<_, String>(0))
            .optional()?
            .and_then(|value| serde_json::from_str(&value).ok())
            .unwrap_or_else(|| json!({})))
    }

    pub fn save_preferences(&self, name: &str, value: &Value) -> Result<()> {
        ensure(value.is_object() && value.to_string().len() <= 16384, "Preferencias inválidas")?;
        self.db.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![format!("profile:{name}"), value.to_string()])?;
        Ok(())
    }

    pub fn login(&mut self, name: String, role: String) -> Result<String> {
        self.expire();
        ensure(self.sessions.len() < 128, "Demasiadas sesiones")?;
        let sid = token();
        self.sessions.insert(
            sid.clone(),
            User {
                name,
                role,
                csrf: token(),
                last: now(),
                created: now(),
            },
        );
        Ok(sid)
    }
    fn expire(&mut self) {
        self.sessions
            .retain(|_, u| u.last + 900 > now() && u.created + 28800 > now());
    }
    pub fn logout(&mut self, sid: &str) {
        self.sessions.remove(sid);
    }
    pub fn session(&mut self, sid: &str) -> Result<User> {
        self.expire();
        let user = self.sessions.get_mut(sid).ok_or("Sesión caducada")?;
        user.last = now();
        Ok(user.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn existing_users_receive_a_default_language() -> Result<()> {
        let dir = std::env::temp_dir().join(format!("runfw-auth-{}", token()));
        std::fs::create_dir(&dir)?;
        let result = (|| {
            let db = Connection::open(dir.join("web.db"))?;
            db.execute_batch(
                "CREATE TABLE users(name TEXT PRIMARY KEY COLLATE NOCASE, hash TEXT NOT NULL,role TEXT NOT NULL);
                 INSERT INTO users VALUES('Reader','test','viewer');",
            )?;
            drop(db);
            let auth = Auth::new(&dir)?;
            assert_eq!(auth.language("Reader")?, "es");
            auth.save_language("reader", "de")?;
            assert_eq!(auth.language("READER")?, "de");
            Ok(())
        })();
        std::fs::remove_dir_all(&dir)?;
        result
    }

    #[test]
    fn passwords() {
        assert!(!password_ok("Abcdefghijkl"));
        assert!(!password_ok("Abc!"));
        assert!(password_ok("Ejemplo-Resistente"));
    }
    #[test]
    fn editor_cannot_apply() {
        let u = User {
            name: "test".into(),
            role: "editor".into(),
            csrf: token(),
            last: now(),
            created: now(),
        };
        assert!(u.allows("update"));
        assert!(!u.allows("apply"));
        assert!(!u.allows("listen"));
    }
}
