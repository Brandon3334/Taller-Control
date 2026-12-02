# Informe técnico de cambios y mejoras — TallerControl

**Fecha:** 2 de diciembre de 2026<br>
**Propósito:** entregar al equipo un resumen verificable de los cambios realizados en el código, las pruebas ejecutadas y las limitaciones que deben reflejarse en el informe y la presentación final.<br>
**Responsable:** completar con el nombre de quien implementó y validó el código.

## 1. Resumen ejecutivo

Se fortaleció el prototipo TallerControl para que el flujo de órdenes no dependa únicamente del almacenamiento del navegador. La aplicación usa un servidor HTTP nativo de Node.js, guarda órdenes localmente en un archivo JSON durante el desarrollo y puede usar PostgreSQL mediante `DATABASE_URL` en producción. Las operaciones administrativas están protegidas con autenticación y el Tracker consulta mediante patente y código de seguimiento.

También se mantuvieron y documentaron las funciones del asistente administrativo: reglas locales, sugerencias operativas, referencias de mantención y estimaciones de precios de demostración. La conexión con un proveedor de lenguaje generativo es opcional; el funcionamiento real de un proveedor externo no se validó con una clave de servicio.

La suite automatizada terminó con **15 pruebas aprobadas**. Los resultados corresponden a un prototipo de demostración y no demuestran, por sí solos, operación en un taller real ni un nivel TRL específico. La conexión real con Neon y el despliegue de Render aún requieren completar la configuración de cuentas y variables.

## 2. Situación técnica abordada

En la versión revisada inicialmente, las órdenes de trabajo se conservaban principalmente en `localStorage`. Aunque existían componentes de servidor y del asistente, el ciclo de órdenes no contaba con persistencia compartida del lado del servidor ni con autenticación obligatoria en todas las operaciones administrativas. Esto limitaba la continuidad entre sesiones y la privacidad de la consulta pública.

Los cambios se enfocaron en esas brechas y conservaron el flujo visual ya existente. Se añadió `pg` para conectar el servidor con PostgreSQL.

## 3. Arquitectura implementada

El flujo técnico actual es:

1. El navegador presenta el panel administrativo y el Tracker público.
2. El servidor de Node.js recibe las solicitudes HTTP y expone las API.
3. En desarrollo, las órdenes se leen y escriben en `data/ordenes.json` (o en la ruta indicada por `ORDERS_FILE`). En producción se guardan en PostgreSQL, configurado mediante `DATABASE_URL`.
4. El servidor entrega al Tracker una proyección limitada de la orden, no el registro administrativo completo.

El servidor utiliza el módulo HTTP nativo de Node.js; **no está implementado con Express**. El modo local conserva el JSON entre reinicios del mismo servidor. El adaptador de producción almacena el listado de órdenes en un campo JSONB de PostgreSQL. El plan gratuito de Render suspende el servicio inactivo; Neon Free conserva la base independientemente del ciclo de vida del servidor, dentro de sus cuotas.

## 4. Cambios realizados

### 4.1 Persistencia y ciclo de vida de órdenes

- Se mantuvo almacenamiento JSON local en `data/ordenes.json` y se agregó un adaptador PostgreSQL en `order-store.js`.
- En producción se crea automáticamente una tabla PostgreSQL que guarda el listado JSONB, con las mismas validaciones y límite de 100 órdenes.
- Las lecturas y escrituras se serializan en el proceso para evitar que operaciones simultáneas sobrescriban cambios.
- Las escrituras del modo local se preparan en un archivo temporal y luego se renombran; PostgreSQL realiza el reemplazo mediante una operación `UPSERT`.
- Se agregó una migración única de las órdenes heredadas del navegador: al iniciar sesión, el panel intenta importarlas si el almacenamiento del servidor está vacío. Después de cargar correctamente las órdenes del servidor, elimina la copia antigua `localStorage`.
- Producción requiere `DATABASE_URL`; si falta, el servidor no usa silenciosamente el almacenamiento local efímero.
- El panel obtiene, crea y actualiza órdenes mediante la API; el navegador ya no es la fuente principal de persistencia.
- Se valida el formato de órdenes, los estados admitidos, los campos modificables, los límites numéricos y el formato de los datos recibidos.
- Se evita crear una orden activa duplicada para la misma patente y se limita esta demo a 100 órdenes.
- Las órdenes nuevas reciben un identificador de OT y un código de seguimiento aleatorio con formato `TC-año-código`.
- Los cambios de estado, bahía, observación y evidencia simulada quedan guardados en el servidor; se actualizan la fecha y la bitácora de la orden.
- La bitácora se limita a las entradas más recientes para mantener acotado el registro.

API administrativa de órdenes:

- `GET /api/ordenes`: lista las órdenes y requiere sesión.
- `POST /api/ordenes`: crea una orden y requiere sesión.
- `PATCH /api/ordenes/OT-...`: actualiza campos permitidos y requiere sesión.
- `POST /api/ordenes/migrar`: importa datos heredados una sola vez y requiere sesión.
- `POST /api/ordenes/restablecer`: restablece los datos de demostración y requiere sesión.

### 4.2 Autenticación y protección del panel

- Se incorporó inicio de sesión administrativo mediante `/api/login`.
- El servidor emite y valida tokens JWT firmados con HMAC-SHA256.
- Las rutas administrativas de órdenes, asistente, sugerencias y estimaciones de precio verifican el token en el servidor; ocultar controles en la interfaz no es la única barrera.
- El token se mantiene en `sessionStorage` durante la sesión de la pestaña. Si la API indica que la sesión expiró, el panel borra el token, oculta las órdenes y solicita iniciar sesión otra vez.
- Se limita la frecuencia de intentos fallidos de inicio de sesión.
- En desarrollo existe un acceso de demostración si no se configuran `ADMIN_USER` y `ADMIN_PASSWORD`. Producción no habilita ese acceso de respaldo.
- Se recomienda no publicar credenciales de demostración en la presentación y reemplazarlas por credenciales de entorno para cualquier uso fuera de la demostración local.

### 4.3 Tracker y privacidad

- El Tracker dejó de consultar las órdenes desde `localStorage`; consulta `GET /api/tracker` con patente y código de seguimiento.
- La ruta pública no requiere iniciar sesión, pero solo encuentra una orden cuando coinciden ambos datos.
- El servidor devuelve una lista permitida de campos necesarios para el cliente, como estado, vehículo, servicio, avance, fecha estimada, responsable, observación pública y bitácora.
- No devuelve campos estructurados de contacto administrativo, como nombre del cliente, RUT, teléfono o correo.
- Se redactan datos personales evidentes que pudieran aparecer en observaciones o entradas de bitácora antes de formar la respuesta pública.
- El Tracker escapa los valores dinámicos antes de insertarlos en el HTML.
- La aplicación presenta el código de seguimiento al crear una orden para que pueda entregarse al cliente.

### 4.4 Asistente y ayudas operativas

- Se conserva un motor local de reglas que funciona sin clave de API y sin enviar preguntas a un proveedor externo.
- El asistente responde preguntas frecuentes y consultas sobre órdenes detenidas, estados, bahías disponibles, carga por responsable y mantenciones.
- Las alertas operativas usan umbrales configurados para diagnóstico, reparación, retiro pendiente y órdenes sin bahía asignada. Son reglas de apoyo configuradas para la demo, no tiempos contractuales.
- Se calculan ocupación de bahías y sugerencias de mantención referenciales. Las recomendaciones deben confirmarse con el manual del fabricante.
- Las alertas operativas de demostración se activan al superar 4 horas en diagnóstico, 48 horas en reparación, 24 horas listo para retiro o 2 horas recibido sin bahía asignada. La ocupación se calcula sobre una capacidad configurada de 8 bahías.
- Las estimaciones de precios usan un catálogo editable o, cuando hay al menos tres registros del servicio, una mediana de visitas simuladas. Se aplican factores referenciales por antigüedad, kilometraje y segmento del vehículo.
- El catálogo de demostración incluye valores base de $145.000 CLP para mantenimiento preventivo, $98.000 CLP para revisión de frenos y $85.000 CLP para falla mecánica; son cifras simuladas y editables, no tarifas reales.
- Los datos del historial y los precios se marcan como simulados; no son tarifas reales ni registros reales de clientes.
- Existe una integración opcional con la API de mensajes de Anthropic, configurada mediante variables de entorno. Tiene límite de tiempo, cuotas y retorno al motor local si falta configuración o falla el proveedor.
- Para el proveedor externo se envían la pregunta redactada y hechos agregados; el servidor sanitiza el contexto y no envía la lista individual completa de órdenes ni sus campos de contacto.
- Las pruebas simulan respuestas y fallos del proveedor. **No se validó una conexión real de pago o gratuita con una clave de proveedor.**
- El asistente entrega apoyo al administrador; no toma decisiones ni modifica órdenes por cuenta propia.

### 4.5 Seguridad, interfaz y documentación

- Se utiliza una lista blanca de archivos estáticos públicos, evitando exponer archivos del servidor, datos, configuración o pruebas mediante solicitudes web.
- Se eliminó el uso de CORS abierto con comodín.
- Se añadieron validaciones de entrada, límites de tamaño y comprobaciones de campos permitidos en solicitudes administrativas.
- Se escapan valores dinámicos del Tracker para reducir el riesgo de insertar HTML no confiable.
- La interfaz muestra que los cambios se guardan en el servidor y etiqueta el dato solicitado al cliente como “Código de seguimiento”.
- La evidencia fotográfica que aparece en la interfaz continúa siendo simulada: no se implementó carga real de archivos.
- Se actualizó el [README.md](./README.md), el ejemplo de configuración, las reglas de exclusión para datos locales y el Blueprint gratuito de Render.
- No se añadieron dependencias npm.

### Archivos principales

- [server.js](./server.js): servidor HTTP, autenticación, API de órdenes y Tracker, sanitización y asistente.
- [order-store.js](./order-store.js): almacenamiento local atómico y adaptador PostgreSQL.
- [app.js](./app.js): sesión del panel, migración inicial y operaciones de órdenes mediante API.
- [tracker.js](./tracker.js) y [tracker.html](./tracker.html): consulta pública por patente y código, con renderizado escapado.
- [index.html](./index.html) y [styles.css](./styles.css): panel y presentación de los cambios guardados en el servidor.
- [assistant/rules.js](./assistant/rules.js), [assistant/prices.js](./assistant/prices.js) y [assistant/historial-demo.js](./assistant/historial-demo.js): reglas, referencias y datos simulados del asistente.
- [test/assistant.test.js](./test/assistant.test.js): suite de pruebas automatizadas.
- [README.md](./README.md), [.env.example](./.env.example), [.gitignore](./.gitignore), [package.json](./package.json), [package-lock.json](./package-lock.json) y [render.yaml](./render.yaml): documentación, dependencias, configuración y despliegue.

## 5. Validación ejecutada

### Pruebas automatizadas

Comando usado en Windows:

```powershell
npm.cmd test
```

**Resultado final: 15 pruebas aprobadas, 0 fallidas.** La suite comprueba:

1. Disponibilidad del servidor de pruebas.
2. Lista blanca de archivos estáticos.
3. Rechazo de tokens ausentes, alterados o vencidos.
4. Requerimiento de sesión y persistencia de órdenes.
5. Validación de altas, prevención de duplicados activos y generación del código de seguimiento.
6. Lista blanca, estados válidos y límites del sanitizador.
7. Respuestas del motor local, preguntas frecuentes, mantenciones y monotonicidad de precios.
8. Coherencia de los registros de visitas simuladas.
9. Validación del endpoint de precios y formato de valores CLP.
10. Retorno a reglas locales ante ausencia de clave o fallos del proveedor LLM.
11. Funcionamiento del catálogo de demostración de patentes.
12. Límite de intentos de inicio de sesión.
13. Cierre del servidor de pruebas.
14. Persistencia JSONB y creación del esquema mediante un pool PostgreSQL simulado.
15. Requerimiento de `DATABASE_URL` en producción.

La suite no abre una conexión real a Neon ni certifica el despliegue remoto.

También se ejecutó `node --check` sobre los archivos JavaScript principales y los archivos de pruebas.

### Prueba manual de flujo

Se recorrió en navegador el flujo de iniciar sesión, cargar órdenes, crear una orden, obtener su código, actualizar el estado y consultar el Tracker. Se verificó que el resultado público mostrara información de seguimiento sin exponer los datos personales comprobados en la prueba.

## 6. Relación con la pauta de evaluación

La implementación aporta evidencia técnica, pero no equivale a que todos los subcriterios estén automáticamente cumplidos ni permite anticipar la calificación. La documentación oficial y la presentación deben incorporar y explicar esa evidencia.

| Subcriterio | Aporte del código | Qué falta verificar o completar |
|---|---|---|
| **3.1.1.1 — Documentación final y manuales** | El README y este informe técnico describen ejecución, configuración, arquitectura, funciones y límites. | No sustituyen por sí solos un manual de usuario, instalación y mantención en la estructura solicitada. El equipo debe elaborar o completar esos manuales según corresponda. |
| **3.1.1.2 — Formato establecido** | El informe técnico está organizado para facilitar su traspaso. | El archivo está en Markdown y no demuestra que se haya utilizado la plantilla/formato oficial. El compañero debe adaptar el contenido al formato entregado por el curso. |
| **3.1.2.3 — Resultados, arquitectura, infraestructura y metodología** | El sistema permite describir una arquitectura de navegador → servidor Node.js HTTP → JSON local en desarrollo o PostgreSQL en producción, además de presentar pruebas y un flujo funcional. | Se necesitan diagramas claros de arquitectura e infraestructura y una explicación de la metodología realmente utilizada. No afirmar que hubo una metodología formal específica si el equipo no la aplicó. |
| **3.1.2.4 — Coherencia con objetivos iniciales** | Persistencia de órdenes, acceso administrativo y seguimiento público son resultados concretos que pueden vincularse con objetivos del proyecto. | Hay que contrastarlos uno por uno con los objetivos aprobados originalmente; esos objetivos deben copiarse desde la propuesta oficial, no reconstruirse de memoria. |
| **3.1.3.5 — Buenas prácticas** | Hay validación de entradas, autenticación en servidor, lista blanca de archivos públicos, protección de datos del Tracker, sanitización, límites, escritura segura del archivo y pruebas automatizadas. | El informe debe explicar por qué estas prácticas son útiles y citar las pruebas realizadas; la suite no es una auditoría de seguridad ni certificación de producción. |
| **3.1.3.6 — Utilidad para el negocio** | La demo representa recepción/gestión de órdenes, actualización de estados y consulta del avance por el cliente. Esto puede reducir consultas manuales y dar visibilidad del servicio. | Presentar el beneficio como utilidad potencial del prototipo. No afirmar ahorros, satisfacción o mejoras operativas medidas si no se evaluaron con un taller. |
| **3.1.4.7 — Fluidez y coherencia al responder** | El código y las pruebas dan material técnico para explicar el funcionamiento. | Depende de la exposición oral: requiere ensayo, claridad y respuestas concisas. No se puede verificar solo inspeccionando el código. |
| **3.1.4.8 — Respuestas técnicas sólidas y formales** | Se pueden fundamentar respuestas con la arquitectura, autenticación, persistencia, privacidad, pruebas y límites documentados. | El equipo debe preparar y ensayar respuestas técnicas. Explicar que localmente se usa JSON y en Render se requiere PostgreSQL, que Render Free suspende servicios inactivos y que el proveedor generativo real no fue validado. |
| **3.1.5.9 — Elementos diferenciadores e innovación** | El Tracker de autoservicio y el asistente de apoyo operativo son elementos que pueden presentarse como diferenciadores del prototipo. | Para argumentar que son innovadores “respecto a lo existente en el mercado”, el compañero debe compararlos con alternativas reales. El código por sí solo no demuestra esa comparación; tampoco se debe anunciar IA generativa activa sin probarla. |
| **3.1.5.10 — Juicio profesional sobre valor al negocio** | Las funciones y pruebas permiten describir el valor esperado y sus límites. | La conclusión profesional debe basarse en resultados y evidencia, diferenciando beneficios esperados de beneficios medidos. La validación en operación real sigue pendiente. |
| **3.1.6.11 — Roles y tareas del equipo** | El trabajo realizado permite identificar una contribución técnica concreta de desarrollo y pruebas. | El equipo debe consignar integrantes, roles y tareas reales según sus capacidades. El usuario administrador del sistema no es lo mismo que los roles de los integrantes. |
| **3.1.6.12 — Gestión del equipo** | La resolución de brechas técnicas puede describirse si el equipo tiene evidencia concreta de coordinación y colaboración. | El código no demuestra motivación, gestión de ventajas/desventajas ni espíritu de equipo. Deben relatarse hechos reales —por ejemplo, cómo se coordinaron o resolvieron dificultades— sin inventar actividades. |

### Conclusión para el responsable del código

La parte técnica está implementada y tiene evidencia comprobable, especialmente para buenas prácticas, utilidad funcional y argumentos técnicos. También proporciona resultados para vincular con los objetivos y una posible propuesta diferenciadora. Sin embargo, la pauta completa incluye documentación en formato oficial, diagramas, metodología, exposición oral y desempeño/organización del equipo; esos puntos requieren trabajo adicional del compañero y del grupo.

En los subcriterios compartidos no se indica explícitamente un objetivo TRL 6 o 7. El prototipo demostrado localmente tampoco es evidencia suficiente para afirmar esos niveles.

## 7. Límites y trabajo pendiente

- El almacenamiento local usa JSON; el modo de despliegue usa PostgreSQL y requiere configurar `DATABASE_URL`.
- Render Free suspende el servicio después de inactividad; la primera solicitud posterior puede tardar cerca de un minuto. Neon Free también tiene cuotas y escala su cómputo a cero al quedar inactivo.
- El despliegue automático no queda habilitado cuando Render se conecta únicamente mediante la URL de un repositorio público.
- La configuración y las pruebas no sustituyen una validación con una base Neon real ni una revisión de respaldos y recuperación.
- No hay administración de varios usuarios o roles internos del taller; existe una cuenta administrativa.
- No hay notificaciones por correo ni carga real de fotografías.
- No se validó el sistema durante una operación real y sostenida en un taller.
- El proveedor de lenguaje generativo no fue probado con credenciales reales; el modo local es el respaldo disponible.
- Si no se configura `SESSION_SECRET` en el entorno del proceso, el servidor genera uno aleatorio al iniciarse y los tokens anteriores dejan de servir al reiniciar.
- Node.js no carga automáticamente el archivo `.env` en este proyecto; las variables deben definirse en el entorno antes de iniciar el servidor.
- Aunque el Tracker filtra la respuesta pública, el almacenamiento administrativo conserva datos de cliente para la gestión de la orden. No deben usarse datos reales en la demo.
- La prueba local de privacidad no sustituye una auditoría de seguridad ni certifica que el sistema sea apto para producción.

## 8. Preparación de la demostración

Desde la carpeta del proyecto, ejecutar:

```powershell
npm.cmd start
```

Abrir el panel en `http://localhost:3000/` y el Tracker en `http://localhost:3000/tracker.html`. El enlace local funciona en el mismo equipo mientras el servidor esté ejecutándose.

Flujo sugerido para mostrar:

1. Iniciar sesión en el panel.
2. Abrir una orden o registrar una recepción de demostración.
3. Cambiar estado u observación y guardar.
4. Mostrar que se entrega un código de seguimiento.
5. Consultar el Tracker con patente y código de una orden de prueba.
6. Señalar que al cliente se le muestra información de seguimiento, no los datos de contacto del registro administrativo.

## 9. Texto base para incorporar al informe del equipo

> En la etapa final se fortaleció el prototipo TallerControl incorporando autenticación administrativa con tokens JWT, operaciones protegidas de órdenes y un Tracker público que consulta por patente y código de seguimiento y entrega únicamente información destinada al cliente. El almacenamiento local utiliza un archivo JSON; la configuración de despliegue permite persistir órdenes en PostgreSQL mediante `DATABASE_URL`. También se mantuvo el asistente administrativo con reglas locales y una integración generativa opcional. La suite automatizada cuenta con 15 pruebas, pero la conexión real a Neon y el despliegue en Render aún requieren validación. El alcance es de demostración: Render Free suspende servicios inactivos y no se ha validado operación sostenida en un taller real.
