const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.ADMIN_USER = 'admin-test@example.invalid';
process.env.ADMIN_PASSWORD = 'test-password-only';
process.env.SESSION_SECRET = 'test-session-secret-not-for-production';
process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;
const testStoreDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'tallercontrol-test-'));
process.env.ORDERS_FILE = path.join(testStoreDirectory, 'ordenes.json');
delete process.env.LLM_API_KEY;
delete process.env.LLM_MODEL;

const { server, signToken, sanitizeOrders, redactPersonalData } = require('../server');
const rules = require('../assistant/rules');
const history = require('../assistant/historial-demo');

let baseUrl;
let token;

async function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, options);
}

async function login() {
  const response = await request('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ correo: process.env.ADMIN_USER, clave: process.env.ADMIN_PASSWORD })
  });
  assert.equal(response.status, 200);
  return (await response.json()).token;
}

function assistantRequest(question = 'Resumen del día', options = {}) {
  return request('/api/asistente', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : { Authorization: `Bearer ${token}` })
    },
    body: JSON.stringify({
      pregunta: question,
      historial: options.history || [],
      contexto: {
        ordenes: [{
          ref: 'OT-1043',
          vehiculo: 'Suzuki Vitara',
          anio: 2022,
          estado: 'En diagnóstico',
          servicio: 'Falla mecánica',
          kilometraje: 64280,
          bahia: 'Bahía 07',
          responsable: 'Responsable demo',
          horasEnEstado: 6,
          rut: '11.111.111-1',
          telefono: '+56912345678',
          correo: 'persona@example.invalid',
          patente: 'ABCD12',
          nota: 'dato privado'
        }]
      }
    })
  });
}

test('servidor disponible para pruebas', async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  token = await login();
});

test('estáticos solo sirven archivos permitidos', async () => {
  for (const file of ['index.html', 'tracker.html', 'api-demo.html', 'app.js', 'tracker.js', 'api-demo.js', 'styles.css']) {
    assert.equal((await request(`/${file}`)).status, 200, `${file} debe servirse`);
  }
  for (const file of ['/.env', '/server.js', '/package.json', '/README.md', '/data/x.json', '/assistant/rules.js', '/test/assistant.test.js']) {
    assert.equal((await request(file)).status, 404, `${file} debe permanecer privado`);
  }
  assert.equal((await request('/index.html?cache=1')).status, 200);
  assert.equal((await request('/%2eenv')).status, 404);
});

test('API protegida rechaza tokens ausentes, alterados y vencidos', async () => {
  const noToken = await request('/api/sugerencias', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contexto: { ordenes: [] } })
  });
  assert.equal(noToken.status, 401);
  const altered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
  assert.equal((await assistantRequest('bahías', { token: altered })).status, 401);
  const expired = signToken('admin', Math.floor(Date.now() / 1000) - 9 * 60 * 60);
  assert.equal((await assistantRequest('bahías', { token: expired })).status, 401);
  assert.equal((await assistantRequest('¿Cuántas bahías hay libres?')).status, 200);
});

test('órdenes requieren sesión y se guardan en el servidor', async () => {
  assert.equal((await request('/api/ordenes')).status, 401);
  assert.equal((await request('/api/ordenes', { method: 'POST' })).status, 401);
  assert.equal((await request('/api/ordenes/OT-1001', { method: 'PATCH' })).status, 401);
  assert.equal((await request('/api/ordenes/migrar', { method: 'POST' })).status, 401);
  assert.equal((await request('/api/ordenes/restablecer', { method: 'POST' })).status, 401);

  const legacyOrder = {
    id: 'OT-1001',
    plate: 'AB-CD-12',
    trackingCode: 'TC-2026-ABC123',
    car: 'Toyota Corolla 2021',
    state: 'En diagnóstico',
    mechanic: 'Mecánico demo',
    bay: 'Bahía 02',
    note: 'Cliente Camila Rojas llamó al +56 9 1234 5678. RUT 11.111.111-1; correo: camila@example.invalid.',
    service: 'Mantenimiento preventivo',
    mileage: 64280,
    estimate: 'Por confirmar',
    updated: 'Ahora',
    createdAt: new Date().toISOString(),
    stateSince: new Date().toISOString(),
    timeline: [['Ahora', 'En diagnóstico', 'Cliente Camila Rojas llamó al +56 9 1234 5678.']],
    customerName: 'Cliente privado',
    rut: '11.111.111-1',
    phone: '+56912345678',
    email: 'cliente@example.invalid'
  };
  const migration = await request('/api/ordenes/migrar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ordenes: [legacyOrder] })
  });
  assert.equal(migration.status, 200);
  assert.equal((await migration.json()).migrada, true);
  const secondMigration = await request('/api/ordenes/migrar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ordenes: [] })
  });
  assert.equal((await secondMigration.json()).migrada, false);

  const loaded = await request('/api/ordenes', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(loaded.status, 200);
  assert.equal((await loaded.json()).ordenes[0].rut, legacyOrder.rut);
  assert.equal((await request('/data/ordenes.json')).status, 404);

  const emptyUpdate = await request('/api/ordenes/OT-1001', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({})
  });
  assert.equal(emptyUpdate.status, 400);

  const update = await request('/api/ordenes/OT-1001', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ estado: 'En reparación', bahia: 'Bahía 03', observacion: 'Reparación iniciada.' })
  });
  assert.equal(update.status, 200);
  assert.equal((await update.json()).orden.state, 'En reparación');
  const savedOrders = JSON.parse(fs.readFileSync(process.env.ORDERS_FILE, 'utf8'));
  assert.equal(savedOrders[0].state, 'En reparación');

  const publicResponse = await request('/api/tracker?patente=ABKL12&codigo=TC-2026-ABC123');
  assert.equal(publicResponse.status, 404);
  const tracker = await request('/api/tracker?patente=ABCD12&codigo=TC-2026-ABC123');
  assert.equal(tracker.status, 200);
  const publicOrder = (await tracker.json()).orden;
  assert.equal(publicOrder.state, 'En reparación');
  for (const field of ['customerName', 'rut', 'phone', 'email', 'brand', 'model']) {
    assert.equal(Object.hasOwn(publicOrder, field), false);
  }
  const publicJson = JSON.stringify(publicOrder);
  for (const privateValue of ['Cliente privado', 'Camila Rojas', '+56 9 1234 5678', '11.111.111-1', 'camila@example.invalid']) {
    assert.equal(publicJson.includes(privateValue), false);
  }
});

test('crear órdenes valida datos, evita duplicados activos y genera código de seguimiento', async () => {
  const response = await request('/api/ordenes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      patente: 'ZZ-TT-99',
      vehiculo: 'Kia Rio 2020',
      servicio: 'Revisión de frenos',
      kilometraje: 50000,
      observacion: 'Revisión inicial.',
      cliente: {
        nombre: 'Persona demo',
        rut: '12.345.678-5',
        telefono: '+56912345678',
        correo: 'persona@example.invalid'
      },
      marca: 'Kia',
      modelo: 'Rio 2020'
    })
  });
  assert.equal(response.status, 201);
  const created = (await response.json()).orden;
  assert.match(created.trackingCode, /^TC-\d{4}-[A-F0-9]{16}$/);

  const duplicate = await request('/api/ordenes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      patente: 'ZZTT99',
      vehiculo: 'Kia Rio 2020',
      servicio: 'Revisión de frenos',
      kilometraje: 50000,
      cliente: {
        nombre: 'Persona demo',
        rut: '12.345.678-5',
        telefono: '+56912345678',
        correo: 'persona@example.invalid'
      }
    })
  });
  assert.equal(duplicate.status, 409);

  const tracker = await request(`/api/tracker?patente=ZZTT99&codigo=${encodeURIComponent(created.trackingCode)}`);
  assert.equal(tracker.status, 200);
  assert.equal((await tracker.json()).orden.id, created.id);
});

test('sanitizador aplica lista blanca, estado y límites', () => {
  const items = Array.from({ length: 105 }, (_, index) => ({
    ref: `OT-${index}`,
    vehiculo: 'V'.repeat(100),
    anio: 2021,
    estado: 'En diagnóstico',
    servicio: 'S'.repeat(100),
    kilometraje: 120000,
    bahia: 'Bahía 1',
    responsable: 'R'.repeat(100),
    horasEnEstado: 2,
    rut: '11.111.111-1',
    telefono: '123456789',
    correo: 'persona@example.invalid',
    patente: 'ABCD12',
    note: '<script>privado</script>',
    desconocido: 'descartar'
  }));
  const safe = sanitizeOrders(items);
  assert.equal(safe.length, 100);
  assert.equal(safe[0].vehiculo.length, 80);
  assert.equal(safe[0].servicio.length, 80);
  for (const field of ['rut', 'telefono', 'correo', 'patente', 'note', 'desconocido']) {
    assert.equal(Object.hasOwn(safe[0], field), false);
  }
  assert.equal(sanitizeOrders([{ estado: 'Estado inventado' }]).length, 0);
  const prompt = redactPersonalData('Cliente Camila Rojas llamó al +56 9 1234 5678 por la patente BTKL42.');
  for (const privateValue of ['Camila Rojas', '+56 9 1234 5678', 'BTKL42']) {
    assert.equal(prompt.includes(privateValue), false);
  }
});

test('motor local responde consultas, FAQ, mantenciones y precio monotónico', () => {
  const orders = [{
    ref: 'OT-1',
    vehiculo: 'Toyota Corolla',
    anio: 2021,
    estado: 'En diagnóstico',
    servicio: 'Mantenimiento preventivo',
    kilometraje: 64280,
    bahia: 'Bahía 1',
    responsable: 'Mecánico demo',
    horasEnEstado: 6
  }];
  assert.match(rules.answer('¿Qué órdenes están detenidas?', orders), /OT-1/);
  assert.match(rules.answer('¿Cuántas bahías hay libres?', orders), /7 bahías libres/);
  assert.match(rules.answer('¿Cómo creo una orden?', orders), /Nueva recepción/);
  assert.match(rules.answer('¿Cómo funciona el Tracker?', orders), /servidor entrega solo información pública/);
  assert.match(rules.answer('Sugerir mantención para Toyota Corolla 2021', orders), /manual del fabricante/);
  assert.match(rules.answer('pregunta sin sentido', orders), /Puedo ayudarte/);
  const common = { marca: 'Toyota', modelo: 'Corolla', anio: 2021, kilometraje: 50000 };
  const low = rules.getServicePrice('Mantenimiento preventivo', common, history, []);
  const older = rules.getServicePrice('Mantenimiento preventivo', { ...common, anio: 2010 }, history, []);
  const higherMileage = rules.getServicePrice('Mantenimiento preventivo', { ...common, kilometraje: 150000 }, history, []);
  assert.equal(low.base, 'historial');
  assert.ok(older.rango.min >= low.rango.min);
  assert.ok(older.rango.max >= low.rango.max);
  assert.ok(higherMileage.rango.min >= low.rango.min);
  assert.ok(higherMileage.rango.max >= low.rango.max);
});

test('historial de visitas tiene volumen y kilometrajes simulados coherentes', () => {
  assert.ok(history.length >= 20 && history.length <= 25);
  const grouped = new Map();
  for (const visit of history) {
    assert.equal(visit.simulado, true);
    const key = `${visit.vehiculo.marca} ${visit.vehiculo.modelo} ${visit.vehiculo.anio}`;
    grouped.set(key, [...(grouped.get(key) || []), visit]);
  }
  for (const visits of grouped.values()) {
    assert.ok(visits.length >= 2 && visits.length <= 6);
    visits.sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (let index = 1; index < visits.length; index += 1) {
      assert.ok(visits[index].kilometraje > visits[index - 1].kilometraje);
    }
  }
});

test('precio sugerido valida entradas y responde con rango CLP', async () => {
  const valid = await request('/api/precio-sugerido', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      servicio: 'Mantenimiento preventivo',
      marca: 'Toyota',
      modelo: 'Corolla',
      anio: 2021,
      kilometraje: 64280
    })
  });
  assert.equal(valid.status, 200);
  const suggestion = await valid.json();
  assert.equal(suggestion.rango.moneda, 'CLP');
  assert.ok(suggestion.rango.min < suggestion.rango.max);
  assert.ok(['historial', 'catalogo'].includes(suggestion.base));
  assert.match(suggestion.aviso, /simulados/);
  const invalid = await request('/api/precio-sugerido', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ servicio: 'no válido', marca: 'Toyota', modelo: 'Corolla', anio: 2021, kilometraje: -1 })
  });
  assert.equal(invalid.status, 400);
});

test('asistente cae a reglas ante falta de clave y fallos del proveedor', async t => {
  const old = {
    key: process.env.LLM_API_KEY,
    model: process.env.LLM_MODEL,
    url: process.env.LLM_API_URL,
    timeout: process.env.LLM_TIMEOUT_MS
  };
  const upstream = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      if (req.url === '/success') {
        upstream.lastPayload = JSON.parse(body);
        res.writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ content: [{ text: 'Respuesta breve desde el modelo.' }] }));
        return;
      }
    if (req.url === '/500') {
      res.writeHead(500).end('proveedor privado');
    } else if (req.url === '/invalid') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{');
    } else {
      const timer = setTimeout(() => res.end('tarde'), 1500);
      res.on('close', () => clearTimeout(timer));
    }
    });
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamUrl = `http://127.0.0.1:${upstream.address().port}`;
  try {
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;
    const absent = await assistantRequest();
    assert.equal(absent.status, 200);
    assert.equal((await absent.json()).fuente, 'reglas');

    process.env.LLM_API_KEY = 'test-only-key';
    process.env.LLM_MODEL = 'test-model';
    process.env.LLM_TIMEOUT_MS = '120';
    process.env.LLM_API_URL = `${upstreamUrl}/success`;
    const success = await assistantRequest('Resumen del día', {
      history: [
        { role: 'user', content: 'Revisa la OT-1048 QWER99' },
        { role: 'assistant', content: 'La orden está asignada a María González.' }
      ]
    });
    assert.equal(success.status, 200);
    assert.equal((await success.json()).fuente, 'llm');
    const sentToModel = JSON.stringify(upstream.lastPayload);
    for (const privateValue of ['11.111.111-1', '+56912345678', 'persona@example.invalid', 'ABCD12', 'dato privado', 'OT-1043', 'OT-1048', 'Suzuki Vitara', 'María González']) {
      assert.equal(sentToModel.includes(privateValue), false, `${privateValue} must not reach the model`);
    }

    for (const route of ['/500', '/invalid', '/hang']) {
      process.env.LLM_API_URL = `${upstreamUrl}${route}`;
      const response = await assistantRequest();
      assert.equal(response.status, 200);
      assert.equal((await response.json()).fuente, 'reglas');
    }
  } finally {
    if (old.key === undefined) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = old.key;
    if (old.model === undefined) delete process.env.LLM_MODEL;
    else process.env.LLM_MODEL = old.model;
    if (old.url === undefined) delete process.env.LLM_API_URL;
    else process.env.LLM_API_URL = old.url;
    if (old.timeout === undefined) delete process.env.LLM_TIMEOUT_MS;
    else process.env.LLM_TIMEOUT_MS = old.timeout;
    await new Promise(resolve => upstream.close(resolve));
  }
});

test('API de patentes mantiene catálogo de demostración', async () => {
  const response = await request('/api/patentes?patente=BTKL42');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).brand, 'Toyota');
});

test('login limita los intentos fallidos por minuto', async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await request('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'incorrecto', clave: 'incorrecta' })
    });
    assert.equal(response.status, 401);
  }
  const limited = await request('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ correo: 'incorrecto', clave: 'incorrecta' })
  });
  assert.equal(limited.status, 429);
});

test('cierra servidor de prueba', async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(testStoreDirectory, { recursive: true, force: true });
  delete process.env.ORDERS_FILE;
});
