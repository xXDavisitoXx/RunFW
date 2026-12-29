#!/bin/sh
set -eu

RELEASE_BASE=https://github.com/xXDavisitoXx/RunFW/releases/latest/download

case "${1:-install}" in
    install|--install) [ "$#" -le 1 ] || exit 2; runfw_action=install ;;
    uninstall|--uninstall) [ "$#" -le 1 ] || exit 2; runfw_action=uninstall ;;
    --local) [ "$#" -le 1 ] || exit 2; runfw_action=local ;;
    *) echo "Uso: sh install-runfw.sh [install|uninstall|--local]" >&2; exit 2 ;;
esac

if [ "$(uname -s)" != Linux ]; then
    echo "RunFW requiere Linux." >&2
    exit 1
fi
if [ ! -d /run/systemd/system ] || ! command -v systemctl >/dev/null 2>&1; then
    echo "RunFW requiere systemd activo." >&2
    exit 1
fi
if [ "$(id -u)" -eq 0 ]; then
    runfw_as_root() { "$@"; }
else
    if ! command -v sudo >/dev/null 2>&1; then
        echo "Falta sudo. Un administrador puede ejecutar el script como root." >&2
        exit 1
    fi
    runfw_as_root() { sudo "$@"; }
    if ! sudo -v; then
        echo "Tu usuario necesita autorización de sudo para administrar RunFW." >&2
        exit 1
    fi
fi

if [ "$runfw_action" = uninstall ]; then
    if [ ! -f /usr/local/libexec/runfw/uninstall.sh ]; then
        echo "No se encuentra el desinstalador instalado de RunFW. Instala la release actual antes de desinstalar una versión antigua." >&2
        exit 1
    fi
    runfw_as_root sh /usr/local/libexec/runfw/uninstall.sh
    exit
fi

if [ "$runfw_action" = local ]; then
    runfw_repo=$(CDPATH= cd "$(dirname "$0")" && pwd)
    if [ ! -x "$runfw_repo/target/release/runfw" ]; then
        echo "Falta target/release/runfw. Compílalo desde el repositorio antes de probar --local." >&2
        exit 1
    fi
    echo "Instalando el binario local $runfw_repo/target/release/runfw"
    runfw_as_root sh "$runfw_repo/deploy/install-system.sh"
    exit
fi

case "$(uname -m)" in
    x86_64|amd64) runfw_arch=x86_64 ;;
    *) echo "Arquitectura no disponible en las releases de RunFW: $(uname -m)" >&2; exit 1 ;;
esac
for runfw_command in curl tar sha256sum mktemp; do
    command -v "$runfw_command" >/dev/null 2>&1 || {
        echo "Falta $runfw_command. Instálalo con el gestor de paquetes de tu distribución." >&2
        exit 1
    }
done
runfw_nft=$(command -v nft || true)
if [ -z "$runfw_nft" ]; then
    for runfw_candidate in /usr/sbin/nft /usr/bin/nft /sbin/nft; do
        if [ -x "$runfw_candidate" ]; then
            runfw_nft=$runfw_candidate
            break
        fi
    done
fi
if [ -z "$runfw_nft" ]; then
    echo "Falta nftables (comando nft). Instálalo antes de continuar." >&2
    exit 1
fi
if ! runfw_as_root "$runfw_nft" -j list tables >/dev/null; then
    echo "nftables no responde. Comprueba el soporte del kernel y los permisos de administración." >&2
    exit 1
fi
if [ ! -x /usr/bin/journalctl ] || ! command -v getent >/dev/null 2>&1 || ! getent group systemd-journal >/dev/null; then
    echo "Se necesitan /usr/bin/journalctl y el grupo systemd-journal." >&2
    exit 1
fi

runfw_tmp=$(mktemp -d "${TMPDIR:-/tmp}/runfw-install.XXXXXXXX")
trap 'rm -rf -- "$runfw_tmp"' EXIT
trap 'exit 1' HUP INT TERM
runfw_asset=runfw-linux-$runfw_arch.tar.gz
echo "Descargando la última release de RunFW ($runfw_arch)..."
curl -fLSs --retry 3 "$RELEASE_BASE/$runfw_asset" -o "$runfw_tmp/$runfw_asset"
curl -fLSs --retry 3 "$RELEASE_BASE/$runfw_asset.sha256" -o "$runfw_tmp/$runfw_asset.sha256"
(cd "$runfw_tmp" && sha256sum -c "$runfw_asset.sha256") || {
    echo "La suma SHA-256 de la release no coincide." >&2
    exit 1
}
mkdir "$runfw_tmp/package"
tar -xzf "$runfw_tmp/$runfw_asset" -C "$runfw_tmp/package"
for runfw_file in runfw deploy/install-system.sh deploy/uninstall-system.sh \
    deploy/runfw.target deploy/runfw-engine.service deploy/runfw-restore.service \
    deploy/runfw-web.service deploy/runfw-journal.service; do
    [ -f "$runfw_tmp/package/$runfw_file" ] || {
        echo "La release está incompleta: $runfw_file" >&2
        exit 1
    }
done
runfw_as_root sh "$runfw_tmp/package/deploy/install-system.sh"
