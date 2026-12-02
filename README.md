# TallerControl

Demo universitaria para gestionar órdenes de trabajo de un taller mecánico. La interfaz está en español y utiliza HTML, CSS y JavaScript vanilla; el backend usa únicamente módulos nativos de Node.js.

## Qué existe hoy

- Panel administrativo con órdenes, estados, filtros y métricas cargadas desde el servidor.
- Recepción de vehículos con validación de kilometraje entero no negativo y consulta de patentes.
- API administrativa de órdenes: lectura, creación, actualización y restablecimiento, protegida con JWT.
- Persistencia local del servidor en `data/ordenes.json`, fuera de la lista blanca de archivos públicos. En el primer inicio de sesión importa una vez los datos de demostración existentes en el navegador.
- Tracker público consultado por patente y código de seguimiento. El servidor entrega solo campos necesarios para el cliente; RUT, teléfono, correo y nombre no se exponen.
- API de patentes `GET /api/patentes?patente=BTKL42`, con catálogo local, caché y consulta Boostr opcional.
- Inicio de sesión para el panel administrativo y sus APIs, mediante JWT HS256.
- Asistente administrativo con consultas de reglas locales, sugerencias operativas, mantenciones referenciales y estimaciones de precios simuladas.
- Lista blanca de archivos estáticos y sanitización de contexto en el servidor.

El archivo JSON permite persistencia entre reinicios del mismo servidor, no es una base de datos ni sincroniza distintas instalaciones. No se deben ingresar datos reales de clientes en esta demo. El historial de visitas y los precios de demostración no representan actividad ni tarifas reales de León Servicios.

## Límites y trabajo pendiente

El despliegue en Render está configurado en `render.yaml`, pero requiere crear el servicio desde el Blueprint y completar las credenciales administrativas. El archivo JSON con disco persistente sirve para esta demo en una sola instancia; no reemplaza una base de datos administrada ni es una solución de producción multiusuario.

## Ejecutar

Requiere Node.js con soporte para `fetch`, `AbortController` y `node:test`. Desde la raíz:

```powershell
npm.cmd start
```

Abrir:

- Panel: http://localhost:3000/
- Tracker: http://localhost:3000/tracker.html
- Demo API: http://localhost:3000/api-demo.html

No se instalan dependencias npm. En desarrollo, si no se configuran credenciales administrativas, el servidor habilita credenciales de demostración y muestra una advertencia. Configura `ADMIN_USER`, `ADMIN_PASSWORD` y `SESSION_SECRET` en el entorno para el uso normal; producción no permite el acceso de demostración.

El archivo `.env` permanece ignorado por Git. `.env.example` enumera las variables admitidas sin incluir valores. Node.js no carga `.env` automáticamente en este proyecto: define las variables en el entorno del proceso antes de iniciar el servidor.

El servidor crea `data/ordenes.json` al iniciar la primera sesión administrativa; la ruta puede cambiarse con `ORDERS_FILE`. Respáldalo manualmente si necesitas conservar la información de la demo; no incluyas ese archivo en una entrega pública si contiene datos de clientes.

## Desplegar en Render

1. En Render, crea un **Blueprint** conectado a este repositorio y a la rama `main`; Render leerá `render.yaml`.
2. Antes de iniciar el servicio, define `ADMIN_USER` y `ADMIN_PASSWORD` en la configuración del Blueprint. `SESSION_SECRET` se genera automáticamente.
3. Al completar el despliegue, abre la URL `onrender.com` que Render asigne. `NODE_ENV=production` desactiva las credenciales de demostración.

El Blueprint monta un disco persistente en `/var/data` y guarda allí `ordenes.json`, para conservar órdenes entre reinicios y despliegues. Render exige un servicio de pago para discos persistentes; revisa el costo que muestra Render antes de crear el servicio. El disco admite una sola instancia y los despliegues pueden tener una breve interrupción. Para uso multiusuario o datos reales, migra a una base de datos administrada y agrega respaldos adecuados.

## Asistente

Las APIs administrativas de órdenes y las rutas `/api/asistente`, `/api/sugerencias` y `/api/precio-sugerido` requieren `Authorization: Bearer`. `GET /api/tracker` es público, pero busca una orden por patente y código de seguimiento y responde con una lista blanca de campos públicos. El modelo recibe la pregunta redactada y hechos agregados; no recibe patentes, notas, datos de contacto ni registros individuales de órdenes.

Sin `LLM_API_KEY` y `LLM_MODEL`, o cuando la API no está disponible, responde el motor de reglas local. El modo generativo usa Anthropic Messages API por defecto y acepta `LLM_API_URL` para pruebas. Tiene timeout, cuotas en memoria y fallback a reglas. El modelo y las sugerencias son apoyo para el administrador, no decisiones automáticas.

Las reglas calculan alertas con umbrales configurados en `assistant/rules.js`; los intervalos de mantención son referenciales y deben confirmarse en el manual del fabricante. El precio usa la mediana del historial simulado cuando hay suficientes registros, y de lo contrario el catálogo editable en `assistant/prices.js`. Todas las estimaciones están claramente marcadas como simuladas.

## API de patentes

La integración opcional utiliza `BOOSTR_API_KEY`, solo en el servidor. El endpoint mantiene normalización, caché en memoria, cuota diaria, timeout y fallback al catálogo local. No requiere autenticación para que la recepción y la demo existentes puedan usarlo.

## Pruebas

Ejecuta la suite nativa:

```powershell
npm.cmd test
```

Las pruebas cubren la lista blanca estática, autenticación administrativa, almacenamiento y actualización de órdenes, privacidad del Tracker, sanitización, reglas, precios, fallback del modelo y el endpoint de patentes.
