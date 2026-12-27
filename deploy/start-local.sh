#!/bin/sh
set -eu

if [ "$(id -u)" -eq 0 ]; then
    echo "Ejecuta este script con tu usuario habitual. Pedirá sudo para instalar los servicios." >&2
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

for runfw_command in cargo cc sudo getent journalctl; do
    if ! command -v "$runfw_command" >/dev/null 2>&1; then
        echo "Falta el comando requerido: $runfw_command" >&2
        exit 1
    fi
done
if [ ! -x /usr/bin/journalctl ] || ! getent group systemd-journal >/dev/null; then
    echo "Se necesita /usr/bin/journalctl y el grupo systemd-journal para leer los logs." >&2
    exit 1
fi

# Comprobar la autorización antes de invertir tiempo en compilar.
if ! sudo -v; then
    echo "Un administrador debe autorizar a tu usuario para usar sudo antes de instalar RunFW." >&2
    exit 1
fi

cd "$(dirname "$0")/.."
# Las herramientas de administración se comprueban con el PATH del instalador root.
sudo sh deploy/install-system.sh --check
runfw_build=$PWD/target
cargo build --locked --release --target-dir "$runfw_build"

if [ -f .runfw/web.db ]; then
    echo "Aviso: se ha encontrado .runfw/web.db. El servicio web usa /var/lib/runfw-web."
    echo "Consulta instalacion.md para trasladar la cuenta y el certificado anteriores."
fi

exec sudo sh deploy/install-system.sh
