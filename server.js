const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT) || 3000;
const BOOSTR_API_KEY = process.env.BOOSTR_API_KEY || '';
const ROOT = __dirname;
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
  const vehicle = payload && typeof payload === 'object' ? payload : {};
  const brand = vehicle.brand && typeof vehicle.brand === 'object'
    ? vehicle.brand.name
    : vehicle.brand || vehicle.marca;
  const model = vehicle.model && typeof vehicle.model === 'object'
    ? vehicle.model.name
    : vehicle.model || vehicle.modelo;

  return {
    plate: vehicle.licensePlate || vehicle.plate || vehicle.patente || plate,
    brand: brand || 'No informado',
    model: model || 'No informado',
    color: vehicle.color || vehicle.colorVehiculo || 'No informado',
    year: vehicle.year || vehicle.anio || 'No informado',
    owner: vehicle.ownerName || vehicle.owner || vehicle.propietario || 'No informado',
    source: 'boostr'
  };
}

async function queryBoostr(plate) {
  if (!BOOSTR_API_KEY) {
    const vehicle = demoVehicles[plate];
    return vehicle
      ? { ...vehicle, owner: 'Dato demo', source: 'api-local-demo' }
      : {
          plate,
          brand: 'No informado',
          model: 'Vehículo no registrado',
          color: 'No informado',
          year: 'No informado',
          owner: 'Dato demo',
          source: 'api-local-demo'
        };
  }

  const response = await fetch(`https://api.boostr.cl/vehicle/${encodeURIComponent(plate)}.json`, {
    headers: {
      Accept: 'application/json',
      'X-API-KEY': BOOSTR_API_KEY
    },
    signal: AbortSignal.timeout(5000)
  });

  if (!response.ok) {
    throw new Error(`Boostr respondió con estado ${response.status}`);
  }

  return normalizeVehicle(await response.json(), plate);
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

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || 'localhost'}`);

  if (request.method === 'GET' && requestUrl.pathname === '/api/patentes') {
    const plate = normalizePlate(requestUrl.searchParams.get('patente'));

    if (!plate || plate.length < 4) {
      sendJson(response, 400, { error: 'Ingresa una patente chilena válida.' });
      return;
    }

    try {
      const vehicle = await queryBoostr(plate);
      sendJson(response, 200, vehicle);
    } catch (error) {
      console.error('Error consultando Boostr:', error.message);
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
