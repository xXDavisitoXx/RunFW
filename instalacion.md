# Instalación de RunFW

## Requisitos

- Linux con systemd activo y el paquete `nftables` instalado.
- Rust con Cargo y un compilador C.
- Acceso a `sudo` para instalar el binario, configurar el grupo de acceso y habilitar el motor.

## Instalar y arrancar

El archivo [deploy/start-local.sh](deploy/start-local.sh) contiene las instrucciones del instalador. Puedes abrirlo como texto antes de ejecutarlo. En el comando de abajo, `sh` es el intérprete de comandos que lee y ejecuta ese archivo. La instalación no requiere Python.

Al ejecutar el archivo se compila RunFW, se solicita `sudo` para instalar el binario y las unidades de systemd, se añade tu usuario al grupo `runfw` y se abre la consola. El motor queda habilitado para arrancar con el equipo.

Si tienes RunFW abierto con `cargo run`, detén esa instancia con `Ctrl+C`. Desde la raíz del repositorio, ejecuta con tu usuario habitual:

```sh
sh deploy/start-local.sh
```

La compilación puede descargar las dependencias de Cargo en el primer arranque.

Abre [https://127.0.0.1:8443](https://127.0.0.1:8443). Si usas el certificado autofirmado, comprueba su huella SHA-256 con la que aparece en la terminal. En la primera instalación, usa el código temporal de la terminal para dar de alta al administrador. Si ya tenías una cuenta en ese repositorio, inicia sesión con ella.

La consola escucha inicialmente en todas las interfaces. Puedes limitar la dirección de gestión desde **Ajustes**. Consulta los detalles de HTTPS en el [README](README.md#https-y-acceso-inicial).

## Qué hace el script

1. Comprueba que se ejecuta con un usuario habitual, que systemd está disponible y que `nft` existe en una de las rutas que reconoce RunFW.
2. Se sitúa en la raíz del repositorio y compila la versión de lanzamiento con `cargo build --locked --release`. El binario queda en `target/release/runfw`.
3. Solicita acceso mediante `sudo`. Si hace falta, crea el grupo de sistema `runfw` y la cuenta de servicio `runfw-engine`, sin inicio de sesión interactivo. Añade tu usuario al grupo `runfw` para que la consola pueda acceder al socket del motor.
4. Instala el binario en `/usr/local/bin/runfw` y copia `runfw-engine.service` y `runfw-restore.service` a `/etc/systemd/system/`. El motor obtiene el permiso `CAP_NET_ADMIN` de su unidad de systemd para administrar nftables.
5. Recarga systemd y reinicia el motor. La unidad de restauración comprueba la política guardada cuando se activa. Si el arranque falla, el script muestra el estado de las dos unidades y se detiene. Si arranca, habilita el motor para los próximos arranques del sistema.
6. Abre la consola en la terminal con tu usuario y el grupo `runfw` mediante `sg`. La consola se conecta al motor a través de `/run/runfw/engine.sock`.

## Volver a abrir la consola

El motor sigue activo al cerrar la consola y arranca con el sistema. Para volver a abrir la consola, ejecuta desde el mismo repositorio:

```sh
sg runfw -c '/usr/local/bin/runfw web'
```

La consola conserva la cuenta y el certificado en `.runfw`. El motor guarda la política en `/var/lib/runfw-engine` y administra la tabla `inet runfw`. Si otro motor ya administra esa tabla, revisa su configuración antes de cambiar de instalación. Las políticas del editor local se guardan en `.runfw/editor.db` y requieren trasladarse manualmente.

## Comprobar la conexión

- **Sincronizado** indica que el motor puede consultar nftables y que el estado de la tabla coincide con el de RunFW.
- **Editor local · sin aplicar** aparece al iniciar con `cargo run` sin argumentos. Cierra el editor y abre la consola con el comando anterior.
- **Motor no disponible** indica que la consola no pudo consultar el motor o que el motor no pudo leer nftables. Comprueba los servicios y sus registros:

  ```sh
  sudo systemctl status runfw-engine.service runfw-restore.service --no-pager
  sudo journalctl -u runfw-engine.service -u runfw-restore.service -b -n 50 --no-pager
  sudo nft -j list tables
  ```

Conectar la consola permite consultar el estado del firewall. Para instalar una política nueva, revisa los cambios y usa **Update** y luego **Apply**. Durante la prueba de 120 segundos, abre una conexión HTTPS nueva y confirma desde ella.
