#!/bin/sh
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

if [ "$(id -u)" -ne 0 ]; then
    echo "La desinstalación necesita root." >&2
    exit 1
fi
for runfw_command in systemctl getent id cut userdel groupdel rm rmdir; do
    command -v "$runfw_command" >/dev/null 2>&1 || {
        echo "Falta el comando requerido: $runfw_command" >&2
        exit 1
    }
done
if [ ! -d /run/systemd/system ]; then
    echo "Se necesita systemd activo para detener RunFW." >&2
    exit 1
fi
if [ ! -x /usr/local/bin/runfw ]; then
    echo "No se encuentra /usr/local/bin/runfw; no se puede limpiar nftables con seguridad." >&2
    exit 1
fi

systemctl stop runfw.target runfw-web.service runfw-engine.service \
    runfw-journal.service runfw-restore.service 2>/dev/null || true
for runfw_unit in runfw-web.service runfw-engine.service runfw-journal.service runfw-restore.service; do
    if systemctl is-active --quiet "$runfw_unit"; then
        echo "El servicio $runfw_unit sigue activo; se cancela la desinstalación." >&2
        exit 1
    fi
done
# El binario reconoce sus cadenas de propiedad y no toca tablas ajenas.
/usr/local/bin/runfw cleanup

systemctl disable runfw.target runfw-restore.service runfw-engine.service \
    runfw-web.service runfw-journal.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/runfw.target \
    /etc/systemd/system/runfw-engine.service \
    /etc/systemd/system/runfw-restore.service \
    /etc/systemd/system/runfw-web.service \
    /etc/systemd/system/runfw-journal.service \
    /etc/systemd/system/multi-user.target.wants/runfw.target \
    /etc/systemd/system/multi-user.target.wants/runfw-restore.service \
    /etc/systemd/system/runfw.target.wants/runfw-engine.service \
    /etc/systemd/system/runfw.target.wants/runfw-web.service \
    /etc/systemd/system/runfw.target.wants/runfw-journal.service
systemctl daemon-reload
systemctl reset-failed runfw.target runfw-engine.service runfw-restore.service \
    runfw-web.service runfw-journal.service >/dev/null 2>&1 || true

rm -f /usr/local/bin/runfw /usr/local/libexec/runfw/uninstall.sh
rmdir /usr/local/libexec/runfw 2>/dev/null || true
rm -rf /var/lib/runfw-engine /var/lib/runfw-web /run/runfw /run/runfw-journal

if [ -f /var/lib/runfw-install/users ]; then
    while IFS= read -r runfw_account; do
        case "$runfw_account" in
            runfw-engine|runfw-web|runfw-journal) ;;
            *) echo "Registro de cuentas inválido: $runfw_account" >&2; exit 1 ;;
        esac
        if getent passwd "$runfw_account" >/dev/null; then
            case "$(getent passwd "$runfw_account" | cut -d: -f7)" in
                */nologin|*/false) ;;
                *) echo "La cuenta $runfw_account ha cambiado; no se elimina." >&2; exit 1 ;;
            esac
            [ "$(id -u "$runfw_account")" -ne 0 ] || exit 1
            userdel "$runfw_account"
        fi
    done < /var/lib/runfw-install/users
fi
if [ -f /var/lib/runfw-install/groups ]; then
    while IFS= read -r runfw_group; do
        case "$runfw_group" in
            runfw|runfw-journal) ;;
            *) echo "Registro de grupos inválido: $runfw_group" >&2; exit 1 ;;
        esac
        if getent group "$runfw_group" >/dev/null; then
            groupdel "$runfw_group"
        fi
    done < /var/lib/runfw-install/groups
fi
rm -rf /var/lib/runfw-install
echo "RunFW desinstalado: servicios, tablas propias, datos y cuentas creadas por el instalador retirados."
