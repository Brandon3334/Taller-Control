const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT) || 3000;
const BOOSTR_API_KEY = process.env.BOOSTR_API_KEY || '';
const ROOT = __dirname;
const MAX_EXTERNAL_REQUESTS_PER_DAY = 5;
const vehicleCache = new Map();
let quotaState = {
  date: getLocalDateKey(),
  externalRequestCount: 0
};
const demoVehicles = {
  BTKL42: { plate: 'BT-KL-42', brand: 'Toyota', model: 'Corolla 2021', color: 'Blanco', year: 2021 },
  LKPS18: { plate: 'LK-PS-18', brand: 'Kia', model: 'Sportage 2020', color: 'Gris', year: 2020 },
  CFRD77: { plate: 'CF-RD-77', brand: 'Mazda', model: '3 2019', color: 'Negro', year: 2019 },
  JJHH63: { plate: 'JJ-HH-63', brand: 'Suzuki', model: 'Vitara 2022', color: 'Rojo', year: 2022 },
  PDTX29: { plate: 'PD-TX-29', brand: 'Nissan', model: 'Versa 2018', color: 'Azul', year: 2018 }
};

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function refreshDailyState() {
  const currentDate = getLocalDateKey();
  if (quotaState.date !== currentDate) {
    quotaState = {
      date: currentDate,
      externalRequestCount: 0
    };
    vehicleCache.clear();
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  response.end(JSON.stringify(payload));
}

function normalizePlate(value) {
  return String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function normalizeVehicle(data, plate) {
  const payload = data && data.data ? data.data : data;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  const vehicle = payload;
  const brand = vehicle.brand && typeof vehicle.brand === 'object'
    ? vehicle.brand.name
    : vehicle.brand || vehicle.marca;
  const model = vehicle.model && typeof vehicle.model === 'object'
    ? vehicle.model.name
    : vehicle.model || vehicle.modelo;
  const hasVehicleData = [
    vehicle.licensePlate,
    vehicle.plate,
    vehicle.patente,
    brand,
    model,
    vehicle.color,
    vehicle.colorVehiculo,
    vehicle.year,
    vehicle.anio
  ].some(Boolean);

  if (!hasVehicleData) {
    return null;
  }

  return {
    plate: vehicle.licensePlate || vehicle.plate || vehicle.patente || plate,
    brand: brand || null,
    model: model || null,
    color: vehicle.color || vehicle.colorVehiculo || null,
    year: vehicle.year || vehicle.anio || null,
    source: 'boostr-api'
  };
}

function getDemoVehicle(plate) {
  const vehicle = demoVehicles[plate];
  return vehicle ? { ...vehicle, source: 'api-local-demo' } : null;
}

function getCachedVehicle(plate) {
  refreshDailyState();
  return vehicleCache.get(plate) || null;
}

function cacheVehicle(plate, vehicle) {
  if (vehicle && vehicle.source === 'boostr-api') {
    vehicleCache.set(plate, vehicle);
  }
  return vehicle;
}

function getFallbackResponse(plate, externalFailure) {
  const vehicle = getDemoVehicle(plate);
  return vehicle
    ? { status: 200, payload: vehicle }
    : {
        status: externalFailure ? 503 : 404,
        payload: {
          error: externalFailure
            ? 'No fue posible consultar el servicio externo y la patente no está disponible en el catálogo de demostración.'
            : 'Patente no disponible en el catálogo de demostración.',
          source: 'api-local-demo'
        }
      };
}

async function queryBoostr(plate) {
  refreshDailyState();

  const cachedVehicle = getCachedVehicle(plate);
  if (cachedVehicle) {
    return { type: 'response', status: 200, payload: cachedVehicle };
  }

  if (!BOOSTR_API_KEY) {
    const fallback = getFallbackResponse(plate, false);
    return { type: 'response', ...fallback };
  }

  if (quotaState.externalRequestCount >= MAX_EXTERNAL_REQUESTS_PER_DAY) {
    const fallback = getFallbackResponse(plate, true);
    return { type: 'fallback', ...fallback };
  }

  quotaState.externalRequestCount += 1;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(`https://api.boostr.cl/vehicle/${encodeURIComponent(plate)}.json`, {
      headers: {
        Accept: 'application/json',
        'X-API-KEY': BOOSTR_API_KEY
      },
      signal: controller.signal
    });

    if (response.status === 404) {
      return {
        type: 'response',
        status: 404,
        payload: {
          error: 'No se encontró información para la patente consultada.',
          source: 'boostr-api'
        }
      };
    }

    if (!response.ok) {
      return { type: 'fallback', ...getFallbackResponse(plate, true) };
    }

    let data;
    try {
      data = await response.json();
    } catch (error) {
      return { type: 'fallback', ...getFallbackResponse(plate, true) };
    }

    const vehicle = normalizeVehicle(data, plate);
    if (!vehicle) {
      return { type: 'fallback', ...getFallbackResponse(plate, true) };
    }

    return { type: 'response', status: 200, payload: cacheVehicle(plate, vehicle) };
  } catch (error) {
    return { type: 'fallback', ...getFallbackResponse(plate, true) };
  } finally {
    clearTimeout(timeout);
  }
}

function serveStatic(request, response) {
  const requestedPath = request.url === '/' ? '/index.html' : request.url;
  const filePath = path.resolve(ROOT, `.${requestedPath}`);

  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Archivo no encontrado');
    return;
  }

  const extension = path.extname(filePath);
  response.writeHead(200, {
    'Content-Type': contentTypes[extension] || 'application/octet-stream'
  });
  fs.createReadStream(filePath).pipe(response);
}

function isValidPlate(plate) {
  return /^[A-Z0-9]{4,8}$/.test(plate);
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || 'localhost'}`);

  if (request.method === 'GET' && requestUrl.pathname === '/api/patentes') {
    const plate = normalizePlate(requestUrl.searchParams.get('patente'));

    if (!isValidPlate(plate)) {
      sendJson(response, 400, { error: 'Formato de patente inválido' });
      return;
    }

    try {
      const result = await queryBoostr(plate);
      sendJson(response, result.status, result.payload);
    } catch (error) {
      sendJson(response, 502, {
        error: 'No fue posible consultar la API de patentes.',
        code: 'UPSTREAM_API_ERROR'
      });
    }
    return;
  }

  if (request.method === 'GET') {
    serveStatic(request, response);
    return;
  }

  response.writeHead(405, { Allow: 'GET' });
  response.end('Método no permitido');
});

server.listen(PORT, () => {
  console.log(`TallerControl disponible en http://localhost:${PORT}`);
  console.log(BOOSTR_API_KEY
    ? 'Consultas reales habilitadas mediante Boostr Chile.'
    : 'Modo boceto: consultas atendidas por la API local de demostración.');
});
