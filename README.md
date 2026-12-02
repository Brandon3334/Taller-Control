# TallerControl

Demo universitaria para gestionar órdenes de trabajo de un taller mecánico. La interfaz está en español y utiliza HTML, CSS y JavaScript vanilla; el backend usa únicamente módulos nativos de Node.js.

## Qué existe hoy

- Panel administrativo con órdenes, estados, filtros y métricas cargadas desde el servidor.
- Recepción de vehículos con validación de kilometraje entero no negativo y consulta de patentes.
- API administrativa de órdenes: lectura, creación, actualización y restablecimiento, protegida con JWT.
- Persistencia local en `data/ordenes.json` durante el desarrollo y PostgreSQL mediante `DATABASE_URL` en producción. En el primer inicio de sesión importa una vez las órdenes heredadas del navegador si el almacenamiento del servidor está vacío.
- Tracker público consultado por patente y código de seguimiento. El servidor entrega solo campos necesarios para el cliente; RUT, teléfono, correo y nombre no se exponen.
- API de patentes `GET /api/patentes?patente=BTKL42`, con catálogo local, caché y consulta Boostr opcional.
- Inicio de sesión para el panel administrativo y sus APIs, mediante JWT HS256.
- Asistente administrativo con consultas de reglas locales, sugerencias operativas, mantenciones referenciales y estimaciones de precios simuladas.
- Lista blanca de archivos estáticos y sanitización de contexto en el servidor.

El archivo JSON local permite persistencia entre reinicios del mismo servidor, pero no sincroniza instalaciones. En Render, las órdenes se guardan en una tabla PostgreSQL como un documento JSONB, con un máximo de 100 órdenes para esta demo. No se deben ingresar datos reales de clientes. El historial de visitas y los precios de demostración no representan actividad ni tarifas reales de León Servicios.

## Límites y trabajo pendiente

El despliegue gratuito en Render está configurado en `render.yaml` y requiere una base PostgreSQL externa gratuita, configurada mediante `DATABASE_URL`. Render Free suspende el servidor cuando queda inactivo; la aplicación puede tardar cerca de un minuto en responder al primer acceso después de la suspensión. Esta arquitectura es para demostración, no para uso multiusuario ni datos reales.

## Ejecutar

Requiere Node.js con soporte para `fetch`, `AbortController` y `node:test`. Instala las dependencias y luego inicia el servidor:

```powershell
npm.cmd install
npm.cmd start
```

Abrir:

- Panel: http://localhost:3000/
- Tracker: http://localhost:3000/tracker.html
- Demo API: http://localhost:3000/api-demo.html

El proyecto utiliza `pg` para PostgreSQL. En desarrollo, si no se configuran credenciales administrativas, el servidor habilita credenciales de demostración y muestra una advertencia. Configura `ADMIN_USER`, `ADMIN_PASSWORD` y `SESSION_SECRET` en el entorno para el uso normal; producción no permite el acceso de demostración y requiere `DATABASE_URL`.

El archivo `.env` permanece ignorado por Git. `.env.example` enumera las variables admitidas sin incluir valores. Node.js no carga `.env` automáticamente en este proyecto: define las variables en el entorno del proceso antes de iniciar el servidor.

En desarrollo, el servidor crea `data/ordenes.json` al guardar la primera orden; la ruta puede cambiarse con `ORDERS_FILE`. Ese archivo está excluido de Git y no se copia al despliegue. En producción, el almacenamiento PostgreSQL se inicializa automáticamente al usar la API de órdenes.

## Desplegar en Render

1. Crea un proyecto PostgreSQL en el plan gratuito de Neon y copia la cadena de conexión que entrega su consola.
2. En Render, crea un **Blueprint** para `https://github.com/Brandon3334/Taller-Control`, rama `main`; Render leerá `render.yaml`.
3. En las variables solicitadas, define `DATABASE_URL`, `ADMIN_USER` y `ADMIN_PASSWORD`. `SESSION_SECRET` se genera automáticamente. No compartas ni subas estas claves a GitHub.
4. Espera el despliegue y abre la URL `onrender.com` que Render asigne. `NODE_ENV=production` desactiva las credenciales de demostración.

Render Free no incluye disco persistente; la base Neon conserva las órdenes aunque el servidor gratuito se suspenda o vuelva a desplegar. Los servicios gratuitos pueden tardar cerca de un minuto en despertar tras 15 minutos sin tráfico. Neon Free también aplica cuotas de uso y escala su base a cero cuando está inactiva. Si conectas el repositorio como URL pública, Render no activa despliegues automáticos para cada cambio futuro; puedes volver a desplegar manualmente o conectar tu cuenta de GitHub en Render.

El archivo local `data/ordenes.json` no se publica ni se importa automáticamente a Neon. Si necesitas conservar órdenes existentes, expórtalas y migra los datos por un procedimiento separado; no subas datos de clientes a GitHub.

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
