# TallerControl

Demo universitaria para gestionar órdenes de trabajo de un taller mecánico y consultar patentes chilenas.

## Descripción

TallerControl permite registrar órdenes de trabajo, conservarlas en el navegador, visualizarlas en el dashboard y consultar su seguimiento mediante un Tracker público. También incluye una demo de la API interna de patentes.

La aplicación utiliza:

- HTML, CSS y JavaScript vanilla.
- Node.js con el módulo nativo `http`.
- `localStorage` para la persistencia local de órdenes.
- Catálogo local de demostración para consultas de patentes.
- Integración opcional con Boostr desde el servidor.

No utiliza base de datos, autenticación, roles ni dependencias externas declaradas.

## Ejecución

Requiere Node.js instalado. Desde la raíz del proyecto:

```powershell
npm.cmd start
```

Abrir:

- Panel: http://localhost:3000/
- Tracker: http://localhost:3000/tracker.html
- Demo API: http://localhost:3000/api-demo.html

No se requiere API Key para utilizar el catálogo local de demostración.

## API de patentes

El endpoint interno es:

```text
GET /api/patentes?patente=BTKL42
```

El servidor normaliza la patente y devuelve únicamente datos públicos controlados. Las respuestas no incluyen propietarios ni otros datos personales.

La integración externa opcional utiliza la variable de entorno `BOOSTR_API_KEY`, que debe permanecer únicamente en el entorno del servidor. Nunca se debe escribir en el código, frontend, respuestas, Git ni capturas.

El servidor incluye:

- Timeout de consulta externa.
- Manejo de errores de red, JSON inválido y códigos HTTP de error.
- Caché en memoria.
- Límite preventivo diario de consultas externas.
- Fallback al catálogo local.
- Respuesta controlada para patentes no disponibles.

## Órdenes de trabajo

El formulario permite registrar:

- Identificador único de OT.
- Código de seguimiento independiente.
- Datos del cliente y vehículo.
- Patente normalizada.
- Kilometraje entero no negativo.
- Motivo de ingreso.
- Estado inicial `Recepcionado`.
- Bahía inicial `Por asignar`.
- Historial inicial.

Las órdenes se conservan en `localStorage`. El Tracker utiliza el almacenamiento local del navegador y no representa sincronización centralizada ni multiusuario.

## Validaciones y optimización

- Se rechazan kilometrajes decimales y negativos.
- Se evita consultar dos veces consecutivas la misma patente durante la creación.
- Las respuestas exitosas y los 404 controlados se reutilizan temporalmente.
- Al cambiar la patente se invalidan los datos anteriores.
- Las respuestas antiguas no se aplican a una patente diferente.

## Estado de las pruebas

Se comprobaron creación, persistencia, dashboard, detalle, validaciones, consulta de patentes, caché, fallback local, privacidad y compatibilidad general.

También se realizaron nueve mediciones Lighthouse en modo Desktop sobre `localhost:3000`. Los resultados promedio fueron:

| Pantalla | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS | Speed Index |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Panel principal | 100 | 95 | 100 | 90 | 0,4 s | 0,4 s | 0 ms | 0,028 | 0,4 s |
| Tracker público | 96,7 | 92 | 100 | 90 | 0,5 s | 0,5 s | 0 ms | 0,0007 | 4,3 s |
| API Demo | 100 | 92 | 100 | 90 | 0,4 s | 0,4 s | 0 ms | 0,028 | 0,4 s |

El Tracker presentó un valor atípico de Speed Index de 12,1 s en una medición; se conserva como observación para revisión futura. Estas mediciones corresponden exclusivamente al entorno local evaluado.

## Historial principal

- `cc4c8cc` — Corrección de consultas duplicadas de patentes.
- `c73b93b` — Integración externa de patentes con fallback local.
- `835e12e` — Implementación de creación de órdenes de trabajo.
- `e920bf2` — Registro del estado inicial de TallerControl.
