# Validador del JSON de políticas

## Qué ocurre al pulsar «Guardar política»

El botón envía la operación `update` al motor. La política no se guarda directamente como texto sin comprobar: primero se convierte al modelo tipado `Policy` y se valida mediante `Policy::compile(...)`.

Si la validación termina correctamente, RunFW guarda la política como una **revisión pendiente** en SQLite (`policy.db`). También registra la operación y aumenta la versión de la política. Guardar no instala todavía las reglas en `nftables`.

## Comprobaciones realizadas

El validador comprueba, entre otros aspectos:

- que el JSON tenga la estructura y los tipos esperados por el modelo `Policy`;
- el límite de reglas y objetos;
- los identificadores válidos y no duplicados;
- los nombres de objetos no repetidos;
- la longitud y el contenido permitido de nombres y comentarios;
- iconos y colores admitidos;
- Tags opcionales (`"tags": ["producción", "oficina"]`): máximo 32 por objeto, de 1 a 40 caracteres Unicode por Tag, sin espacios al principio o al final, comas, caracteres de control ni duplicados (sin distinguir mayúsculas);
- referencias a objetos y grupos existentes;
- ciclos, tipos incompatibles y límites de expansión de grupos;
- cadenas base válidas (`prerouting`, `input`, `forward`, `output` y `postrouting`);
- familias IP válidas (`ip` o `ip6`);
- estados de conexión válidos y sin duplicados;
- flags TCP válidas, sin duplicados y compatibles con servicios exclusivamente TCP;
- protocolos, interfaces, direcciones y puertos compatibles;
- acciones y destinos admitidos;
- límites de negaciones, expresiones y tamaños de reglas.

Durante esta fase también se genera el JSON de comandos que se utilizará para construir la tabla gestionada de `nftables`. Si alguna comprobación falla, se devuelve un error y la revisión no se guarda.

## Comprobación contra nftables

La comprobación del propio `nftables` se hace al pulsar **Apply**, antes de modificar el firewall. RunFW genera una transacción completa y la envía primero con:

```text
nft -j -c -f -
```

La opción `-c` hace que `nft` compruebe la transacción sin aplicarla. Si `nft` rechaza el JSON, la instalación se cancela y se recupera el estado anterior.

Si la comprobación es correcta, RunFW verifica que la tabla no haya cambiado por un proceso externo y entonces envía la misma transacción para instalarla:

```text
nft -j -f -
```

Después consulta la tabla y verifica que la instalación pertenece a RunFW. La política queda inicialmente en una prueba temporal de 30 segundos y debe confirmarse desde una conexión HTTPS nueva.

## Resumen

| Acción | Resultado |
|---|---|
| Guardar política | Valida el modelo, genera el JSON de `nftables` y guarda una revisión pendiente en SQLite. |
| Apply | Comprueba el JSON con `nft -j -c -f -` y, si todo es correcto, instala la transacción. |
| Confirmar | Convierte la instalación temporal en la política activa. |


## Flags TCP

Al crear o editar una regla, el desplegable **Flags** aparece con TCP o con un objeto/grupo de servicios exclusivamente TCP. Permite marcar `fin`, `syn`, `rst`, `psh`, `ack`, `urg`, `ece` y `cwr`. Al cambiar a otro protocolo o a TCP/UDP se limpia la selección.

La propiedad opcional `tcp_flags` guarda la selección como una lista de nombres en minúsculas. Se compara la combinación completa: `["syn", "ack"]` equivale a `tcp flags == syn,ack`; las demás flags deben estar desactivadas. Sin selección no se añade ninguna condición de flags. También se puede filtrar por flags sin restringir el puerto: en ese caso la regla se limita a TCP.

Este selector no permite máscaras ni representar una coincidencia NULL (todas las flags a cero).

## Filtrado en PREROUTING y POSTROUTING

Access Control muestra los cinco hooks en orden: PREROUTING, INPUT, FORWARD, OUTPUT y POSTROUTING, incluso sin reglas. En PREROUTING y POSTROUTING se admiten `accept` y `drop`; `reject` se limita a INPUT, FORWARD y OUTPUT. El selector **Cadenas** permite configurar `accept` o `drop` por defecto para los cinco hooks mediante `drop_by_default`.

La propiedad `chain` sigue indicando el hook. El motor envía las reglas `accept`/`drop` de routing a cadenas de tipo `filter` independientes, llamadas `prerouting_filter` y `postrouting_filter`, con prioridad 0. Así se evalúan todos los paquetes. PREROUTING se filtra después de DNAT (prioridad -100) y POSTROUTING antes de SNAT (prioridad 100). Ambas cadenas nuevas aceptan por defecto salvo configuración explícita.

Al crear o editar una regla en la pestaña **NAT**, el selector muestra las acciones de traducción compatibles con la cadena elegida. Las cadenas de tipo NAT tienen política `accept`.

| Acción | Cadenas | Valor de `target` |
|---|---|---|
| `dnat` | PREROUTING y OUTPUT | Dirección IP de destino de la misma familia que la regla |
| `snat` | INPUT y POSTROUTING | Dirección IP de origen de la misma familia que la regla |
| `masquerade` | POSTROUTING | Vacío |
| `redirect` | PREROUTING y OUTPUT | Puerto local o rango opcional |

`redirect` dirige el tráfico al propio equipo. Con `target` vacío conserva el puerto original. Para cambiar el puerto, la regla debe identificar un único protocolo de transporte (TCP, UDP, SCTP o DCCP). Las flags TCP también identifican el protocolo.
