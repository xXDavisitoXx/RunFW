# RunFW

Consola HTTPS para administrar una tabla de nftables en Linux. El motor y el servidor están escritos en Rust seguro. El ejecutable incorpora HTML, CSS y JavaScript sin CDN. No se necesita un servidor de base de datos.

## Arrancar con nftables

En Linux x86_64 con systemd, instala la última release publicada sin Rust ni compilador:

```sh
curl -fsSL https://raw.githubusercontent.com/xXDavisitoXx/RunFW/main/install-runfw.sh | sh
```

El script comprueba `sudo` (si no eres root), `nftables`, `journalctl`, el grupo `systemd-journal` y las herramientas de descarga; verifica la suma SHA-256 del paquete y configura los servicios. Si prefieres inspeccionarlo antes, descarga [install-runfw.sh](install-runfw.sh) y ejecútalo con `sh install-runfw.sh`. Una actualización con el mismo comando conserva la cuenta, el certificado y las políticas.

Para desinstalar y borrar los datos de RunFW y sus tablas nftables propias:

```sh
curl -fsSL https://raw.githubusercontent.com/xXDavisitoXx/RunFW/main/install-runfw.sh | sh -s -- uninstall
```

También puedes ejecutar `sh install-runfw.sh uninstall` con el script descargado. La desinstalación elimina las cuentas y grupos que creó el instalador, pero conserva cuentas preexistentes y tablas nftables sin marca de propiedad RunFW. Haz una copia de las políticas y certificados que quieras conservar antes de desinstalar. Consulta la [guía de instalación](instalacion.md) para los requisitos y los detalles.

### Instalación desde el código fuente

Para desarrollo, en Linux con systemd, nftables, Cargo y un compilador C, detén cualquier instancia anterior de RunFW y ejecuta desde el repositorio con tu usuario habitual.

```sh
sh deploy/start-local.sh
```

El script comprueba el acceso a `sudo` antes de compilar e instala el motor, la web y el lector del journal con cuentas de servicio propias sin login. Habilita `runfw.target` para arrancarlos con el equipo y muestra el token del primer administrador en la terminal y el comando para consultar la huella HTTPS. Abre [https://127.0.0.1:8443](https://127.0.0.1:8443) en el navegador; los servicios siguen activos al cerrar la terminal. Para reiniciar los tres procesos, usa `sudo systemctl restart runfw.target`.

La consola instalada guarda su cuenta y certificado en `/var/lib/runfw-web`; el motor usa `/var/lib/runfw-engine` para su política. Una instalación anterior que usase `.runfw/web.db` requiere el traslado descrito en la [guía de instalación](instalacion.md#trasladar-la-consola-local-anterior). Las políticas del editor local usan una base aparte. El modo web escucha inicialmente en todas las interfaces. Consulta [HTTPS y acceso inicial](#https-y-acceso-inicial) para configurar la dirección de gestión.

## Probar el editor sin privilegios

Con Rust, Cargo y una herramienta de compilación C disponibles, desde la raíz del proyecto ejecuta lo siguiente.

```sh
cargo run --locked --offline -- editor
```

En una máquina nueva, Cargo necesitará descargar primero las dependencias de `Cargo.lock`. SQLite se compila con el proyecto. El servidor usa como directorio privado `.runfw` y escucha inicialmente en [https://127.0.0.1:8443](https://127.0.0.1:8443). El editor funciona sin el motor. Permite crear, validar, guardar y descartar políticas. Apply y Revert están desactivados y los datos de este modo se guardan por separado.

1. Comprueba en el navegador que la huella SHA-256 del certificado coincide con la que muestra la consola local. Si el navegador no permite comprobarla, utiliza un certificado de confianza antes de enviar secretos.
2. Introduce el código temporal que aparece en el terminal o en el archivo privado `.runfw/activation`. Caduca a los 15 minutos. Si caduca antes de completar el alta, reinicia el proceso para generar otro.
3. Crea el administrador. La contraseña requiere al menos 12 caracteres, una mayúscula, una minúscula y un símbolo. Se guarda un hash Argon2id con sal individual. Las sesiones residen en memoria y caducan tras 15 minutos de inactividad o a las 8 horas.
4. Revisa la política inicial en **Políticas**. Puedes crear direcciones, redes y servicios en **Objetos**, añadir reglas y revisar **JSON** y **Comparar** antes de pulsar **Update**.

## HTTPS y acceso inicial

Si tienes una CA interna, la opción preferente es preparar antes de arrancar un archivo privado `https.pem` dentro de `RUNFW_DIR` con el certificado de servidor, los intermedios y la clave privada PEM sin cifrar. El certificado debe incluir los nombres o IP de administración en SAN. Protege el archivo con modo 0600 y el directorio con 0700. Nunca distribuyas ese archivo a los clientes.

Si no hay archivo, el proceso genera un par único y un certificado autofirmado válido durante 365 días para localhost, 127.0.0.1 y ::1. Para agregar nombres o direcciones al generarlo, configura por ejemplo `RUNFW_SAN=fw.lab.example,192.0.2.10` antes del primer arranque. Un certificado autofirmado requiere comprobar su identidad por un canal de confianza. La consola permite sustituirlo en caliente desde **Ajustes**. Se validan formato, vigencia de la hoja, existencia de SAN, uso de servidor y coincidencia con la clave. Verifica por separado la cadena de confianza y la cobertura del nombre que utilizas.

En modo **web** la escucha inicial es `0.0.0.0:8443` y `[::]:8443` cuando hay IPv6. Prepara la red de gestión y limita el acceso antes de arrancar. La escucha sigue activa después del alta. Configura la dirección de gestión en Ajustes. Se puede seleccionar una IP local o todas con `*` y un puerto de 1024 a 65535. Una IP concreta puede pertenecer a una interfaz de gestión. La selección por nombre de dispositivo queda pendiente. Tras cambiar la escucha hay 30 segundos para abrir la nueva URL, iniciar sesión si es necesario y confirmar desde Ajustes. Si la política activa contiene **RunFW Web Acces Rule**, el motor prueba el puerto nuevo en esa regla. Al confirmar, también actualiza las revisiones guardadas que la incluyen. Si la prueba vence o se reinicia la consola, se recuperan la escucha y la regla confirmadas.

## Política y recuperación

| Acción | Efecto |
| --- | --- |
| Edición | Borrador local de la pestaña. Se pierde al cerrarla. |
| Update | Valida y guarda una revisión pendiente compartida en SQLite. El motor conectado ejecuta también la comprobación de nft. |
| Descartar | Descarta solo los cambios locales sin guardar y recupera la última revisión guardada. No modifica la revisión compartida ni nftables. |
| Apply | Instala la revisión pendiente como prueba durante 30 segundos. |
| Revert | Prueba la revisión anterior confirmada. Las dos revisiones anteriores se conservan; al confirmar una reversión se avanza hacia la más antigua. Tras la primera aplicación, la revisión anterior es la plantilla inicial. |
| Defecto | Carga la plantilla inicial en el borrador local con un aviso. No guarda ni aplica la política hasta pulsar los botones correspondientes. |
| Confirmar | Requiere una conexión HTTPS abierta después de la instalación. |
| Revertir ahora | Cancela la prueba y recupera la última política confirmada. |

Al crear el primer administrador, RunFW prepara una política inicial si la base de políticas está vacía. En input, las reglas de conexiones establecidas, loopback, descubrimiento IPv6 y HTTPS van antes de **Input Default Rule**, que descarta al final el resto del tráfico. Forward permite las conexiones establecidas y descarta el resto por defecto. **Output Default Rule** permite todo el tráfico saliente. Añade antes de **Apply** las excepciones que necesite el equipo, por ejemplo SSH o DHCP. La activación usa la confirmación habitual de **Apply**.

En el primer acceso con el motor conectado, **Access Control** incorpora al borrador las reglas de filtrado compatibles. Las reglas detectadas se resaltan en naranja y las de la plantilla de RunFW en verde. Las expresiones que RunFW aún no admite se pueden inspeccionar en las filas **Solo consulta**. La pestaña **nftables existente** permite consultar las reglas originales por tabla y cadena. Revisa y guarda el borrador con **Guardar política** antes de aplicar. Las tablas existentes siguen activas y pueden afectar al tráfico. Tras confirmar **Apply**, las reglas guardadas recuperan su color habitual.

El motor serializa las operaciones y rechaza escrituras con una versión obsoleta. Elige la política para input, forward y output desde **Cadenas**. Mantén acceso por consola durante las pruebas.

En **Objetos**, el buscador está a la izquierda, junto a Explorer. **Exportar Objetos** descarga todos los objetos del borrador, incluidos los que oculta el buscador, con sus grupos, iconos y colores en un archivo JSON (`format: "runfw-objects"`, `version: 1`). **Importar Objetos** admite ese archivo, una lista de objetos, una política JSON con `objects` o una copia de estado JSON (usa `staged` y, si no existe, `active`). No lee directamente bases SQLite ni el JSON nativo de nftables. El límite de archivo es 5 MB y el total máximo es 2000 objetos. La importación conserva las IDs y reutiliza los objetos idénticos. Si una ID tiene contenido diferente o coinciden nombres con IDs distintas, muestra ambos objetos para editarlos y elegir cuál conservar o descartar el nuevo. Para conservar dos objetos con IDs distintas hay que resolver los nombres repetidos. Las IDs no se editan, para mantener las referencias. Los cambios se revisan en una copia local y se confirman juntos al importar. Los miembros de un grupo deben estar en el archivo o existir ya en el destino. Se valida antes de modificar el borrador; después hay que pulsar **Guardar política** y, para instalar los cambios, **Apply**.

En **Access Control** y **NAT**, los botones **Importar Políticas / Exportar Políticas**, junto a **Restablecer vista**, transfieren únicamente las reglas de su pestaña. La exportación de políticas usa `format: "runfw-policies"`, `version: 2` y referencias a objetos por ID; no incluye objetos ni las decisiones por defecto de las cadenas. Importa primero los objetos para conservar sus IDs. También se admiten exportaciones anteriores (versión 1) con referencias por nombre. La regla de acceso web de RunFW no se transfiere.

La tabla gestionada es `inet runfw`. Si ese nombre está ocupado al empezar, RunFW crea y usa `inet runfw_managed` para su política. El motor valida un modelo de datos cerrado, genera JSON, ejecuta `nft -j -c -f -` y envía la transacción completa con `nft -j -f -`. La actualización recrea solo esa tabla y reinicia sus contadores. Una cadena sin hook identifica cada instalación. El motor comprueba el estado al consultar la política y antes de aplicar. Un escritor externo concurrente puede interferir entre la comprobación y el envío. Evita administrar esta tabla desde otros programas. Las demás tablas pueden modificar el resultado final del filtrado.

SQLite registra primero la intención de aplicar. Si se pierde acceso, deja transcurrir el plazo. El motor funciona independientemente de la web. Al arrancar, `restore` recupera la política confirmada cuando falta la tabla y descarta las pruebas pendientes. Si encuentra una tabla incompatible, detiene la restauración para permitir revisión manual. Para investigar desde una consola local consulta el estado de los servicios, sus mensajes y la tabla gestionada que indica el Monitor. Conserva una copia de las bases y de la tabla antes de resolver un conflicto. Detener la web o el motor deja las reglas del kernel activas.

## Servicios para Linux con systemd

Las unidades de [deploy](deploy/) están preparadas para el binario de `cargo build --release --locked` ubicado en `/usr/local/bin/runfw`, controlado por root. El instalador configura las tres cuentas y los cuatro servicios, y habilita `runfw.target` junto con la restauración al arrancar. Las tres unidades persistentes incluyen `PartOf=runfw.target`, de modo que parar o reiniciar el target propaga la operación a esos procesos. La restauración se ejecuta una vez y queda fuera de los reinicios del conjunto. Revisa las unidades en una máquina virtual con consola de recuperación antes de habilitar los servicios.

| Proceso | Cuenta y grupo | Responsabilidad |
| --- | --- | --- |
| runfw restore | runfw-engine, grupo runfw | Restaurar antes de network-pre.target, después de nftables.service |
| runfw engine | runfw-engine, grupo runfw | Administrar nft con CAP_NET_ADMIN y conservar policy.db en /var/lib/runfw-engine |
| runfw web | runfw-web, grupo runfw y suplementario runfw-journal | Servir HTTPS y conservar web.db, activation y https.pem en /var/lib/runfw-web |
| runfw journal | runfw-journal, grupo runfw-journal y suplementario systemd-journal | Consultar exclusivamente eventos de RunFW bajo petición |

Se necesitan las tres cuentas de servicio sin acceso interactivo, los grupos de las plantillas, systemd y un ejecutable nft con soporte JSON en /usr/sbin, /usr/bin o /sbin. El lector requiere /usr/bin/journalctl. Cada servicio crea sus directorios privados mediante systemd. Los sockets son `/run/runfw/engine.sock` y `/run/runfw-journal/reader.sock`. Los grupos suplementarios se asignan desde las unidades de systemd. El instalador no añade al usuario humano a estos grupos. Restringe los grupos a las cuentas indicadas. Cualquier proceso con acceso al socket del motor podría solicitar modificaciones de la tabla. El control de roles se aplica en el servidor web.

En un despliegue de laboratorio revisa el orden de arranque efectivo con los demás gestores de red y de firewall. El servicio de restauración se ordena antes de la red, pero un fallo de restauración por sí solo no impide que Linux levante interfaces. No dupliques las reglas de RunFW en nftables.conf.

## Permisos y registros

- **Viewer** consulta políticas y objetos.
- **Auditor** añade acceso al journal y al historial de políticas.
- **Editor** añade Update y Discard.
- **Operator** añade instalación, confirmación y reversión.
- **Admin** gestiona además usuarios, certificado y escucha.

La pestaña Logs muestra inicialmente los eventos de las últimas 24 horas de las reglas que tenían activado **Registrar en el journal** cuando se produjo el tráfico. **Aciertos** solo activa el contador de la regla y no afecta a los logs. La pestaña consulta mensajes del kernel con prefijo RunFW por intervalos rápidos (hora, día, semana o mes), todo el tiempo disponible o un intervalo personalizado en la hora local del navegador. Se pueden consultar los últimos 100, 200 o 500 eventos del intervalo, con actualización manual o automática cada 5, 10, 30 o 60 segundos. La actualización automática se pausa cuando la pestaña del navegador está oculta o hay un diálogo abierto. Los filtros se aplican sobre los eventos recibidos, después del límite, y se conservan al actualizar. La búsqueda admite texto y campos `src:`, `dst:`, `service:`, `action:`, `rule:`, `in:`, `out:`, `spt:` y `dpt:`; por ejemplo, `src:"Servidor web" action:drop` o `dst:192.168.1.0/24`. El botón + dentro del campo de consulta abre un selector de equipos, redes y grupos de direcciones. Al elegir uno se inserta solo su nombre entre comillas en la propia consulta; los atajos Origen y Destino añaden `src:` y `dst:` cuando se necesitan. La consulta puede combinar origen y destino, y también admite varios valores del mismo campo (coincide cualquiera de ellos). Los nombres, iconos y colores de los objetos aparecen en la tabla junto a las direcciones y puertos. Al seleccionar un evento se muestra el mensaje original y accesos para filtrar por sus campos. El filtro por regla utiliza el identificador de la política. Tras actualizar el binario hay que reiniciar también `runfw-journal.service`, ya que la consulta incluye ahora el intervalo solicitado. RunFW no almacena tráfico ni copia el journal en SQLite. La retención del sistema depende de journald. El historial de políticas contiene hora, usuario y operación. El límite de 10 eventos por segundo con ráfaga de 20 se aplica al registro de cada regla, independientemente de su veredicto.

## Pruebas

```sh
cargo fmt --check
cargo clippy --locked --offline --all-targets -- -D warnings
cargo test --locked --offline
cargo build --locked --offline
python3 tests/https.py
python3 tests/rule_editor.py # Chromium o Firefox; también RUNFW_TEST_BROWSER=/ruta/al/navegador
cargo test --locked --offline -- --ignored --exact policy::tests::groups_in_new_namespace --nocapture
cargo test --locked --offline -- --ignored --exact engine::tests::nft_in_new_namespace --nocapture
```

La prueba HTTPS usa Python estándar, OpenSSL, el puerto local 8443 y datos temporales. La última prueba requiere unshare y espacios de usuario y red habilitados. Crea una red temporal separada y verifica el aislamiento antes de ejecutar nft. Las pruebas no habilitan unidades del sistema.

## Alcance actual

Access Control agrupa las reglas en PREROUTING, INPUT, FORWARD, OUTPUT y POSTROUTING. Los cinco grupos permiten configurar su política por defecto desde **Cadenas**. PREROUTING y POSTROUTING admiten `accept` y `drop` en cadenas de filtrado independientes de NAT; las políticas existentes conservan `accept` por defecto en estos dos hooks. Las traducciones permanecen en la pestaña NAT.

Se admiten objetos IP individuales, listas de direcciones o redes de una misma familia, servicios TCP/UDP/SCTP/DCCP y rangos de puertos, grupos IP y de servicios con miembros por referencia y grupos anidados, negación, interfaces, estados de conexión, accept, drop, reject, SNAT, DNAT, masquerade y redirect. El explorador permite buscar objetos por nombre, valor o Tags y consultar referencias.

**Dashboard** es la pantalla inicial. Muestra los aciertos acumulados de las reglas activas de RunFW con contador, agrupados por hook y acción de filtrado o NAT. La lectura se actualiza al iniciar sesión, al pulsar **Dashboard** o al usar **Recargar** en esa pantalla. Los aciertos de una regla individual se consultan en **Políticas**.

Al crear o editar cualquier objeto, el campo opcional **Tags** admite etiquetas separadas por comas, por ejemplo `producción, oficina, servidores`. Se eliminan los espacios sobrantes y los duplicados sin distinguir mayúsculas. Se permiten hasta 32 Tags de 40 caracteres por objeto. Aparecen junto al nombre y se pueden buscar en Objetos, Explorer y los selectores de objetos de reglas, grupos y logs. Se conservan al guardar, exportar e importar objetos.

En **Objetos → Nuevo objeto**, elige **Grupo IP** o **Grupo de servicios**, asigna un nombre y marca sus miembros. Puedes incluir otros grupos del mismo tipo. Selecciona después el grupo desde el botón **+** de origen/destino (grupos IP) o servicio (grupos de servicios) en una regla. Al modificar los miembros, todas las reglas que referencian el grupo usan su nuevo contenido tras guardar y aplicar la política. Por ejemplo, `Servidores_web` puede reunir los objetos `Web_01` y `Web_02`, y `Servicios_web` los servicios TCP 80 y TCP 443.

Los grupos IP separan IPv4 de IPv6. Los grupos de servicios admiten distintos protocolos con puerto y rangos; los protocolos sin puerto se siguen usando directamente en las reglas. Se pueden crear grupos vacíos y asignar objetos desde el desplegable con buscador del formulario del objeto. Para usar un grupo en una regla debe contener miembros. Cada grupo admite hasta 128 miembros y hasta 4096 elementos al expandirse. Se rechazan ciclos, referencias inexistentes y tipos incompatibles, incluso en grupos sin usar. Las referencias muestran los grupos que contienen un objeto y las reglas afectadas; no se puede eliminar un objeto mientras esté en uso.

Quedan pendientes la edición de todas las expresiones nativas, la gestión de otras familias de tablas, roles personalizables, MFA, una auditoría de seguridad independiente, pruebas de carga, pruebas visuales en navegadores y pruebas de arranque en distintas distribuciones. La interfaz está en español. La versión actual es para evaluación en laboratorio.

En origen y destino, el selector Explorer permite añadir varios objetos o grupos. Cada selección aparece con un botón para quitarla; se combina como «cualquiera de estos miembros» y se conserva al editar. Las direcciones seleccionadas deben pertenecer a la misma familia IP.

El editor de reglas permite seleccionar varias interfaces de entrada y salida mediante casillas. Cada dirección coincide con cualquiera de las interfaces seleccionadas. Ofrece las interfaces detectadas por el backend en `/sys/class/net` y actualiza la lista al abrir el editor y al interactuar con los selectores de interfaz, sin consultas periódicas. Incluye interfaces físicas, virtuales y loopback del espacio de nombres de red del proceso del motor (o del editor local). Requiere sysfs montado y accesible. Any, None y el valor vacío omiten el filtro por interfaz. Si una interfaz seleccionada desaparece, se conserva su nombre y se muestra como no disponible para evitar modificar la regla.
