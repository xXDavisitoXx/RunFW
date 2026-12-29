# Instalación de RunFW

## Requisitos

- Linux con systemd activo, `nftables`, `/usr/bin/journalctl` y el grupo `systemd-journal`.
- Arquitectura x86_64 para el paquete precompilado.
- `sudo` instalado y tu usuario autorizado para usarlo. Instalar el paquete sudo no concede esa autorización: debe hacerlo un administrador.
- `curl`, `tar`, `sha256sum` y herramientas de administración de usuarios y grupos (`useradd`, `groupadd`, `getent`, `nologin`).

## Instalar y arrancar

Detén cualquier instancia anterior de RunFW que estés ejecutando en la terminal con `Ctrl+C`. Para instalar la última release publicada, ejecuta con tu usuario habitual:

```sh
curl -fsSL https://raw.githubusercontent.com/xXDavisitoXx/RunFW/main/install-runfw.sh | sh
```

El script comprueba los requisitos, descarga `runfw-linux-x86_64.tar.gz` de la última release y verifica su SHA-256 antes de pedir a root que instale el binario y las unidades. No compila ni necesita Rust en el equipo de destino. Puedes volver a ejecutarlo para actualizar sin borrar `/var/lib/runfw-engine` ni `/var/lib/runfw-web`.

Para desinstalar, incluyendo los datos privados y las tablas nftables marcadas como propias de RunFW:

```sh
curl -fsSL https://raw.githubusercontent.com/xXDavisitoXx/RunFW/main/install-runfw.sh | sh -s -- uninstall
```

El desinstalador se guarda en `/usr/local/libexec/runfw/uninstall.sh`, por lo que también puedes ejecutar `sudo sh /usr/local/libexec/runfw/uninstall.sh` sin descargar nada. Detiene y deshabilita los servicios, retira binario, unidades, directorios de datos, sockets y cuentas creadas por este instalador. Conserva las cuentas preexistentes y las tablas sin marcador de propiedad. No borra copias que hayas guardado en otras rutas ni el historial global de journald o del navegador.

### Probar la instalación antes de publicar la release

Si ya existe `target/release/runfw`, desde la raíz del repositorio ejecuta:

```sh
sh install-runfw.sh --local
```

Si tu terminal está dentro de `deploy`, como en el ejemplo anterior, vuelve primero a la raíz:

```sh
cd ..
sh install-runfw.sh --local
```

`--local` solicita `sudo` y usa el binario existente. No descarga una release ni compila nada. `deploy/install-system.sh` es el paso interno que se ejecuta como root; no lo lances directamente con `sh` como usuario habitual.

Después de probar, desinstala desde la raíz del repositorio con:

```sh
sh install-runfw.sh uninstall
```

Este comando borra los datos instalados en `/var/lib/runfw-engine` y `/var/lib/runfw-web`, además de los servicios y las tablas nftables propias. Guarda antes cualquier política, cuenta o certificado que quieras conservar.

### Compilar durante el desarrollo

Si necesitas compilar el binario primero, con Rust, Cargo y un compilador C (`cc`) ejecuta desde la raíz:

```sh
sh deploy/start-local.sh
```

`start-local.sh` es la opción de desarrollo que compila antes de instalar. También puedes ejecutarlo desde `deploy`. Puedes revisar [start-local.sh](deploy/start-local.sh) e [install-system.sh](deploy/install-system.sh). La instalación no requiere Python.

Este método de desarrollo comprueba los requisitos y solicita sudo antes de compilar. Compila con `cargo build --locked --release` como tu usuario habitual; la primera compilación puede descargar dependencias. Después instala el binario, configura las cuentas y unidades de systemd y arranca los servicios. Espera a que la web confirme la escucha HTTPS y muestra en la terminal el token para la configuración inicial, si todavía no hay administrador. Puedes repetir el mismo comando para instalar una versión nueva: conserva los datos de `/var/lib/runfw-*` y reinicia los tres procesos.

Si vienes del arranque local anterior, consulta [cómo trasladar la cuenta y el certificado](#trasladar-la-consola-local-anterior). El instalador avisa si encuentra `.runfw/web.db`, pero no lo copia automáticamente.

Abre [https://127.0.0.1:8443](https://127.0.0.1:8443). Consulta la huella SHA-256 del certificado y la dirección de escucha:

```sh
sudo journalctl -u runfw-web.service -b -n 30 --no-pager
```

Si usas el certificado autofirmado, compara la huella con la que muestra el navegador antes de introducir credenciales. Para crear el primer administrador, usa el token que muestra el instalador al terminar. Si necesitas consultarlo de nuevo:

```sh
sudo cat /var/lib/runfw-web/activation
```

El código caduca a los 15 minutos. Si caduca antes del alta, ejecuta `sudo systemctl restart runfw-web.service` y vuelve a consultarlo. Después del alta, inicia sesión con la cuenta creada; ya no necesitas código.

Los procesos siguen activos al cerrar la terminal. La consola escucha inicialmente en todas las interfaces; configura el acceso de gestión y limita la escucha desde **Ajustes**. Consulta los detalles de HTTPS en el [README](README.md#https-y-acceso-inicial).

## Cuentas y permisos

| Servicio | Usuario:grupo | Permisos adicionales |
| --- | --- | --- |
| Motor | `runfw-engine:runfw` | `CAP_NET_ADMIN` para nftables |
| Web | `runfw-web:runfw` | Grupo suplementario `runfw-journal` para el socket de logs |
| Lector de logs | `runfw-journal:runfw-journal` | Grupo suplementario `systemd-journal` |

Las tres cuentas son de sistema, sin contraseña de acceso ni shell interactivo. Si ya existen, el instalador comprueba el grupo principal y que no tengan shell de login ni UID 0. No modifica silenciosamente una cuenta incompatible.

Systemd concede la capacidad del motor y los grupos suplementarios al arrancar cada proceso. La web administra el firewall mediante `/run/runfw/engine.sock` y consulta los eventos filtrados de RunFW mediante `/run/runfw-journal/reader.sock`. El usuario que instala no se añade a esos grupos y los procesos no ejecutan sudo durante su funcionamiento.

El instalador copia el binario a `/usr/local/bin/runfw` y las unidades a `/etc/systemd/system/`, con propietario root. Habilita `runfw.target` y `runfw-restore.service` para el arranque. La unidad de restauración usa la cuenta del motor y recupera la política confirmada antes de la red. Un fallo de restauración no impide por sí solo que Linux levante interfaces.

## Gestionar los servicios

Para reiniciar, parar o arrancar los tres procesos juntos:

```sh
sudo systemctl restart runfw.target
sudo systemctl stop runfw.target
sudo systemctl start runfw.target
```

Ejecuta la operación que necesites. También puedes reiniciar solo la web sin reiniciar el motor:

```sh
sudo systemctl restart runfw-web.service
```

`runfw-restore.service` es una tarea de arranque, no un cuarto proceso permanente. Queda fuera del reinicio del target. Parar los servicios deja las reglas del kernel activas.

Para desactivar el arranque automático, deshabilita el target y la restauración. Si tenías unidades habilitadas individualmente con una instalación anterior, deshabilítalas también.

## Trasladar la consola local anterior

La consola instalada usa `/var/lib/runfw-web`, no `.runfw`. El motor conserva su política en `/var/lib/runfw-engine`. No copies `editor.db` sobre la base del motor: el editor usa políticas independientes.

Para conservar la cuenta, los ajustes de la web y el certificado de una consola local anterior, cierra primero esa instancia limpiamente. Tras instalar los servicios, detén la nueva web y guarda una copia de su directorio. Desde la raíz del repositorio, si existen `.runfw/web.db` y `.runfw/https.pem`, ejecuta:

```sh
sudo systemctl stop runfw-web.service
sudo cp -a /var/lib/runfw-web /var/lib/runfw-web.backup
sudo install -o runfw-web -g runfw -m 0600 .runfw/web.db .runfw/https.pem /var/lib/runfw-web/
sudo systemctl start runfw-web.service
```

Elige otro nombre para la copia si `/var/lib/runfw-web.backup` ya existe. No copies una base SQLite mientras la instancia anterior siga abierta. Conserva `.runfw` como respaldo. Después del traslado, usa tus credenciales anteriores y la dirección de escucha guardada.

El instalador anterior podía añadir tu usuario al grupo `runfw`. La instalación como servicios ya no necesita esa pertenencia. Si solo la usabas para la consola local, puedes retirarla con `sudo gpasswd -d "$USER" runfw` y cerrar y abrir sesión para renovar los grupos.

## Instalación por un administrador sin sudo

Si tu usuario no está autorizado para sudo, puedes compilar sin privilegios:

```sh
cargo build --locked --release
```

Después, un administrador puede entrar en una sesión root, situarse en este repositorio y ejecutar `sh deploy/install-system.sh`. Ese paso utiliza el binario ya compilado y no ejecuta Cargo como root.

## Comprobar la conexión

- **Sincronizado** indica que el motor puede consultar nftables y que el estado de la tabla coincide con el de RunFW.
- **Editor local · sin aplicar** aparece al iniciar con `cargo run` sin argumentos. Cierra el editor y abre la consola instalada en el navegador.
- **Motor no disponible** indica que la consola no pudo consultar el motor o que el motor no pudo leer nftables. Comprueba los servicios y sus registros:

  ```sh
  sudo systemctl status runfw.target runfw-engine.service runfw-restore.service runfw-web.service runfw-journal.service --no-pager
  sudo journalctl -u runfw-engine.service -u runfw-restore.service -u runfw-web.service -u runfw-journal.service -b -n 80 --no-pager
  sudo nft -j list tables
  ```

En el primer acceso, revisa las reglas existentes en naranja y la plantilla de RunFW en verde. Las reglas compatibles se incorporan al borrador de **Access Control**. **Guardar política** valida y publica el borrador en RunFW sin modificar nftables. **Apply** instala la política publicada en `inet runfw`; si esa tabla ya existe, la reemplaza y conserva su contenido anterior durante la prueba. Si se cancela o caduca, restaura la tabla anterior. Durante la prueba de 30 segundos, abre una conexión HTTPS nueva y confirma desde ella.
