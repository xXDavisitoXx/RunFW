#!/bin/sh
set -eu

if [ "$(id -u)" -eq 0 ]; then
    echo "Ejecuta este script con tu usuario habitual. El script pedirá sudo para instalar el motor." >&2
    exit 1
fi

if [ ! -d /run/systemd/system ] || ! systemctl show --property=Version >/dev/null 2>&1; then
    echo "Este instalador necesita Linux con systemd activo." >&2
    exit 1
fi

if [ ! -x /usr/sbin/nft ] && [ ! -x /usr/bin/nft ] && [ ! -x /sbin/nft ]; then
    echo "Instala el paquete nftables de tu distribución y vuelve a ejecutar el script." >&2
    exit 1
fi

cd "$(dirname "$0")/.."
runfw_user=$(id -un)
runfw_build=$PWD/target
cargo build --locked --release --target-dir "$runfw_build"

sudo -v
if ! getent group runfw >/dev/null; then
    sudo groupadd --system runfw
fi
if ! id runfw-engine >/dev/null 2>&1; then
    sudo useradd --system --gid runfw --shell "$(command -v nologin)" runfw-engine
fi
if ! id -nG "$runfw_user" | tr ' ' '\n' | grep -Fxq runfw; then
    sudo usermod -aG runfw "$runfw_user"
fi

sudo install -o root -g root -m 0755 "$runfw_build/release/runfw" /usr/local/bin/runfw
sudo install -o root -g root -m 0644 deploy/runfw-engine.service deploy/runfw-restore.service /etc/systemd/system/
sudo systemctl daemon-reload
if ! sudo systemctl restart runfw-engine.service; then
    sudo systemctl --no-pager status runfw-engine.service runfw-restore.service >&2 || true
    exit 1
fi
sudo systemctl enable runfw-engine.service

exec sg runfw -c 'RUNFW_SOCKET=/run/runfw/engine.sock /usr/local/bin/runfw web'
