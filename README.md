# RunFW

**A self-hosted web console for Linux nftables.** Build and review firewall policies in a browser, apply them with a timed safety check, and inspect rule activity without giving the web process direct firewall privileges.

![Linux x86_64](https://img.shields.io/badge/platform-Linux%20x86__64-0078D4) ![nftables](https://img.shields.io/badge/firewall-nftables-0A7E5C) ![Three cores](https://img.shields.io/badge/architecture-3%20cores-7B3FB8) ![Laboratory evaluation](https://img.shields.io/badge/status-laboratory%20evaluation-E69F00) ![Spanish UI](https://img.shields.io/badge/UI-Spanish-555555)

RunFW combines a Rust policy engine, an HTTPS console, and an isolated journal reader. HTML, CSS, and JavaScript are bundled into the executable; policy and account data use embedded SQLite. There is no CDN or separate database server to operate.

> [!IMPORTANT]
> The current release is intended for **laboratory evaluation**. Keep console access while testing firewall changes. The web interface is currently in Spanish.

## Why RunFW

| Benefit | How it works |
| --- | --- |
| **Safer policy changes** | Validate a draft, apply it for a 30-second trial, then confirm from a fresh HTTPS connection. An unconfirmed trial rolls back. |
| **Separated privileges** | The web and journal services run without firewall capabilities. Only the engine receives `CAP_NET_ADMIN`. |
| **Low operational overhead** | One Rust executable, bundled frontend assets, embedded SQLite, and three persistent services. No CDN or database daemon is required. Actual resource use depends on the host and workload. |
| **Useful visibility** | View rule counters, policy history, and RunFW kernel events. Logs stay in the system journal rather than being copied to SQLite. |
| **Scoped changes** | RunFW manages its own `inet runfw` table, or `inet runfw_managed` if that name is occupied. Other nftables tables remain in place. |

## How the three cores work

```mermaid
flowchart LR
    Browser[Browser] <-->|HTTPS :8443| Web[Web core<br/>UI, accounts, roles, drafts]
    Web <-->|Unix socket| Engine[Engine core<br/>validate and apply policy]
    Web <-->|Unix socket| Journal[Journal core<br/>read RunFW events]
    Engine -->|CAP_NET_ADMIN| NFT[nftables in Linux kernel]
    Journal -->|read only| Logs[systemd journal]
    Engine --> Policy[(SQLite policy.db)]
    Web --> Accounts[(SQLite web.db)]
    Restore[Boot-time restore<br/>one-shot helper] -->|confirmed policy| NFT
    Policy --> Restore
```

1. **Web core (`runfw-web`)** serves HTTPS, handles users and roles, and keeps drafts and account data. It has no `CAP_NET_ADMIN`.
2. **Engine core (`runfw-engine`)** validates the policy model, checks the generated nftables transaction with `nft -j -c -f -`, and applies it with `nft -j -f -`. It serializes changes and rejects stale writes.
3. **Journal core (`runfw-journal`)** reads RunFW kernel events on request. It does not duplicate traffic logs into the application database.

A separate, one-shot **restore** service recovers the last confirmed policy at boot if the managed table is missing. It discards unfinished trials. Stopping the web or engine process does not remove rules already active in the kernel.

## Install

**Requirements:** Linux x86_64, running systemd, nftables with JSON support, `/usr/bin/journalctl`, the `systemd-journal` group, `curl`, `tar`, `sha256sum`, `mktemp`, and root or sudo access. The release installer does not require Rust.

Download and inspect the [installer](install-runfw.sh), then run:

```sh
sh install-runfw.sh
```

Or install the latest release directly:

```sh
curl -fsSL https://raw.githubusercontent.com/xXDavisitoXx/RunFW/main/install-runfw.sh | sh
```

The installer checks prerequisites, verifies the downloaded archive against its SHA-256 file, creates service accounts and systemd units, and displays the initial activation token. Re-running it for an update preserves the account, certificate, and policies. See the [installation guide](instalacion.md) for deployment details and migration from earlier local installations.

Open `https://127.0.0.1:8443` on the host. The generated certificate is self-signed: compare its SHA-256 fingerprint with the one shown locally before entering secrets. The activation code expires after 15 minutes. Create an administrator with a password of at least 12 characters, including an uppercase letter, a lowercase letter, and a symbol.

> [!WARNING]
> The installed web service initially listens on `0.0.0.0:8443` and `[::]:8443` where IPv6 is available. Restrict access to a management network before starting it, or configure the management address in **Settings**. A local editor started with `cargo run` listens on loopback instead.

### Install a locally built release

From the repository root:

```sh
cargo build --release --locked
sh install-runfw.sh --local
```

Restart the three persistent services together with `sudo systemctl restart runfw.target`.

## First policy change

1. Review the initial policy in **Policies**. Its input chain permits established connections, loopback, IPv6 discovery, and web management before its final drop rule. Forward defaults to drop; output defaults to accept.
2. Add any access your host needs, such as SSH or DHCP, **before** applying the policy. Existing nftables tables may still affect the final result.
3. Select **Update** to save and validate a pending revision. Select **Apply** to start its 30-second trial.
4. Open a new HTTPS connection and **Confirm** the trial. If access is lost, let the timer expire so RunFW restores the last confirmed policy. **Revert now** cancels a trial immediately.

RunFW supports address and service objects, nested groups, access control and NAT rules, counters, policy history, and searchable journal events. Import and export are available for objects and for rules in the Access Control and NAT views. For current format details and limitations, see the [installation guide](instalacion.md) and [JSON validator guide](Validador-json.md).

## Security model and limits

- The three persistent services run under separate noninteractive accounts. Unix sockets connect the web service to the engine and journal reader; systemd restricts their capabilities and filesystem access.
- Passwords use individually salted Argon2id hashes. Sessions are held in memory and expire after 15 minutes of inactivity or eight hours.
- Roles are **Viewer**, **Auditor**, **Editor**, **Operator**, and **Admin**, with progressively broader access.
- You can provide a trusted certificate in `RUNFW_DIR/https.pem`. Otherwise RunFW creates a unique self-signed certificate. Verify its identity and the management hostname before entering credentials.
- A timed Apply protects against many lockouts, but it does not replace out-of-band console access. A conflicting external writer can still interfere with the managed nftables table. Avoid managing that table with another program.
- Independent security auditing, load testing, cross-distribution boot testing, and support for every native nftables expression are still pending.

## Uninstall

Back up any policies and certificates you want to keep. Uninstallation **removes RunFW service units, its owned nftables tables, application data, and accounts or groups created by the installer**. Pre-existing accounts and nftables tables without RunFW ownership markers are retained.

With a downloaded installer:

```sh
sh install-runfw.sh uninstall
```

Or use the current installer remotely:

```sh
curl -fsSL https://raw.githubusercontent.com/xXDavisitoXx/RunFW/main/install-runfw.sh | sh -s -- uninstall
```

## Development and verification

With Rust, Cargo, and a C compiler, run the browser editor without firewall privileges:

```sh
cargo run --locked -- editor
```

It uses a private `.runfw` directory and `https://127.0.0.1:8443`. You can edit and validate policies there, but **Apply** and **Revert** are disabled without the engine. On a fresh machine, Cargo must download the dependencies in `Cargo.lock` first.

```sh
cargo fmt --check
cargo clippy --locked --offline --all-targets -- -D warnings
cargo test --locked --offline
```

The repository also includes HTTPS, browser editor, and optional network namespace tests under [`tests/`](tests/).
