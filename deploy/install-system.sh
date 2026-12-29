#!/bin/sh
set -eu

# No depender del PATH de la sesión del usuario ni de la configuración de sudo.
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

if [ "$(id -u)" -ne 0 ]; then
    echo "Este paso interno necesita root. Desde la raíz del repositorio usa sh install-runfw.sh --local; solicitará sudo." >&2
    exit 1
fi
if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != --check ]; }; then
    echo "Uso: $0 [--check]" >&2
    exit 1
fi
for runfw_command in systemctl getent useradd groupadd nologin install cut mv rm cat sleep mkdir; do
    if ! command -v "$runfw_command" >/dev/null 2>&1; then
        echo "Falta el comando de administración requerido: $runfw_command" >&2
        exit 1
    fi
done
if [ ! -d /run/systemd/system ] || ! systemctl show --property=Version >/dev/null 2>&1; then
    echo "Se necesita systemd activo." >&2
    exit 1
fi
if [ ! -x /usr/sbin/nft ] && [ ! -x /usr/bin/nft ] && [ ! -x /sbin/nft ]; then
    echo "Instala el paquete nftables antes de continuar." >&2
    exit 1
fi
if [ ! -x /usr/bin/journalctl ] || ! getent group systemd-journal >/dev/null; then
    echo "Se necesita /usr/bin/journalctl y el grupo systemd-journal." >&2
    exit 1
fi
if [ "${1:-}" = --check ]; then
    exit 0
fi
cd "$(dirname "$0")/.."
runfw_binary=target/release/runfw
if [ -x ./runfw ]; then
    runfw_binary=./runfw
fi
if [ ! -x "$runfw_binary" ] || [ ! -f deploy/uninstall-system.sh ]; then
    echo "Faltan el binario o los archivos de instalación de RunFW." >&2
    exit 1
fi
install -d -o root -g root -m 0700 /var/lib/runfw-install
install -d -o root -g root -m 0755 /usr/local/libexec/runfw
runfw_nologin=$(command -v nologin)
for runfw_group in runfw runfw-journal; do
    if ! getent group "$runfw_group" >/dev/null; then
        groupadd --system "$runfw_group"
        echo "$runfw_group" >> /var/lib/runfw-install/groups
    fi
done
for runfw_account in runfw-engine runfw-web runfw-journal; do
    runfw_group=runfw
    if [ "$runfw_account" = runfw-journal ]; then
        runfw_group=runfw-journal
    fi
    if ! getent passwd "$runfw_account" >/dev/null; then
        useradd --system --gid "$runfw_group" --no-create-home \
            --home-dir /nonexistent --shell "$runfw_nologin" "$runfw_account"
        echo "$runfw_account" >> /var/lib/runfw-install/users
    else
        # No reutilizar silenciosamente una cuenta interactiva o con otro grupo.
        runfw_shell=$(getent passwd "$runfw_account" | cut -d: -f7)
        case "$runfw_shell" in
            */nologin|*/false) ;;
            *) echo "La cuenta $runfw_account permite login. Revísala antes de instalar." >&2; exit 1 ;;
        esac
        if [ "$(id -u "$runfw_account")" -eq 0 ] || [ "$(id -gn "$runfw_account")" != "$runfw_group" ]; then
            echo "La cuenta $runfw_account tiene UID o grupo incompatible. Revísala antes de instalar." >&2
            exit 1
        fi
    fi
done
# Los grupos suplementarios se conceden en las unidades de systemd.
# No se concede acceso directo al motor ni al journal al usuario instalador.
install -d -o root -g root -m 0755 /usr/local/bin
runfw_staged=/usr/local/bin/.runfw-install.$$
trap 'rm -f "$runfw_staged"' EXIT
trap 'exit 1' HUP INT TERM
install -o root -g root -m 0755 "$runfw_binary" "$runfw_staged"
mv -fT "$runfw_staged" /usr/local/bin/runfw
install -o root -g root -m 0755 deploy/uninstall-system.sh /usr/local/libexec/runfw/uninstall.sh
install -o root -g root -m 0644 deploy/runfw-engine.service \
    deploy/runfw-restore.service deploy/runfw-web.service \
    deploy/runfw-journal.service deploy/runfw.target /etc/systemd/system/
systemctl daemon-reload
# Retirar el token de la instancia anterior antes de generar uno nuevo.
systemctl stop runfw-web.service
rm -f /var/lib/runfw-web/activation
if ! systemctl restart runfw.target; then
    systemctl --no-pager --full status runfw.target runfw-engine.service \
        runfw-restore.service runfw-web.service runfw-journal.service >&2 || true
    exit 1
fi
# El target espera el arranque de los procesos; comprobar también fallos inmediatos.
for runfw_service in runfw-engine.service runfw-web.service runfw-journal.service; do
    if ! systemctl is-active --quiet "$runfw_service"; then
        systemctl --no-pager --full status runfw-engine.service runfw-web.service runfw-journal.service >&2 || true
        exit 1
    fi
done
runfw_attempt=0
while :; do
    # Type=exec confirma exec(), pero la web aún puede estar inicializando SQLite/TLS.
    # El mensaje de escucha se emite después de preparar el alta del administrador.
    runfw_invocation=$(systemctl show runfw-web.service --property=InvocationID --value)
    runfw_ready=
    if [ -n "$runfw_invocation" ]; then
        runfw_ready=$(journalctl --no-pager -q -o cat -n 1 \
            "_SYSTEMD_INVOCATION_ID=$runfw_invocation" --grep='^HTTPS en ' || true)
    fi
    if [ -n "$runfw_ready" ] && systemctl is-active --quiet runfw-web.service; then
        break
    fi
    runfw_attempt=$((runfw_attempt + 1))
    if [ "$runfw_attempt" -ge 30 ]; then
        echo "La web no confirmó el arranque en 30 segundos. Revisa sus registros:" >&2
        journalctl -u runfw-web.service -b -n 30 --no-pager >&2 || true
        exit 1
    fi
    sleep 1
done
systemctl enable runfw-restore.service runfw.target
echo "RunFW instalado. Abre https://127.0.0.1:8443 (o la dirección configurada)."
echo "Huella HTTPS y dirección de escucha: sudo journalctl -u runfw-web.service -b -n 30 --no-pager"
if [ -s /var/lib/runfw-web/activation ]; then
    echo "Token para la configuración inicial (válido durante 15 minutos):"
    cat /var/lib/runfw-web/activation
    echo
else
    echo "La configuración inicial ya está completada. Inicia sesión con tu cuenta."
fi
echo "Si el código caduca antes del alta: sudo systemctl restart runfw-web.service"
echo "Reiniciar todos los procesos: sudo systemctl restart runfw.target"
