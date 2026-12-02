const plateApiConfig = {
  enabled: true,
  baseUrl: '/api',
  timeoutMs: 5000
};

let lastPlateLookup = {
  plate: '',
  status: 'idle',
  info: null
};

const seedVehicleCatalog = {
  'BT-KL-42': { plate: 'BT-KL-42', brand: 'Toyota', model: 'Corolla 2021', color: 'Blanco', year: 2021, owner: 'Camila Rojas' },
  'LK-PS-18': { plate: 'LK-PS-18', brand: 'Kia', model: 'Sportage 2020', color: 'Gris', year: 2020, owner: 'Ignacio Morales' },
  'CF-RD-77': { plate: 'CF-RD-77', brand: 'Mazda', model: '3 2019', color: 'Negro', year: 2019, owner: 'Valentina Silva' },
  'JJ-HH-63': { plate: 'JJ-HH-63', brand: 'Suzuki', model: 'Vitara 2022', color: 'Rojo', year: 2022, owner: 'Jorge Álvarez' },
  'PD-TX-29': { plate: 'PD-TX-29', brand: 'Nissan', model: 'Versa 2018', color: 'Azul', year: 2018, owner: 'Paula Díaz' }
};

function normalizePlate(value) {
  return (value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function buildMockPlateInfo(plate) {
  const normalized = normalizePlate(plate);
  const record = seedVehicleCatalog[normalized] || {
    plate: normalized,
    brand: 'Vehículo',
    model: 'No registrado',
    color: 'No informado',
    year: 'No informado',
    owner: 'No informado'
  };
  return {
    plate: record.plate,
    brand: record.brand,
    model: record.model,
    color: record.color,
    year: record.year,
    owner: record.owner,
    source: 'demo'
  };
}

function normalizePlateResponse(data, fallbackPlate) {
  const payload = data && typeof data === 'object' && !Array.isArray(data) ? data.data || data : {};
  if (!payload || Object.keys(payload).length === 0) {
    return null;
  }

  return {
    plate: payload.plate || payload.patente || fallbackPlate,
    brand: payload.brand || payload.marca || 'Vehículo',
    model: payload.model || payload.modelo || 'No registrado',
    color: payload.color || payload.colorVehiculo || payload.color_vehiculo || 'No informado',
    year: payload.year || payload.anio || 'No informado',
    owner: payload.owner || payload.propietario || 'No informado',
    source: 'api'
  };
}

async function fetchPlateInfo(plate) {
  const normalized = normalizePlate(plate);
  if (!normalized || normalized.length < 4) {
    return { status: 'invalid', info: null };
  }

  if (lastPlateLookup.plate === normalized && lastPlateLookup.status !== 'idle') {
    return lastPlateLookup;
  }

  if (!plateApiConfig.enabled) {
    lastPlateLookup = { plate: normalized, status: 'success', info: buildMockPlateInfo(normalized) };
    return lastPlateLookup;
  }

  let response;
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), plateApiConfig.timeoutMs);
    try {
      response = await fetch(`${plateApiConfig.baseUrl}/patentes?patente=${encodeURIComponent(normalized)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal
      });
    } finally {
      window.clearTimeout(timeout);
    }

    if (response.status === 404) {
      lastPlateLookup = { plate: normalized, status: 'not-found', info: null };
      return lastPlateLookup;
    }

    if (!response.ok) {
      throw new Error(`Patente no disponible (${response.status})`);
    }

    const data = await response.json();
    const info = normalizePlateResponse(data, normalized);
    lastPlateLookup = info
      ? { plate: normalized, status: 'success', info }
      : { plate: normalized, status: 'error', info: null };
    return lastPlateLookup;
  } catch (error) {
    console.warn('Fallo la consulta a la API de patentes:', error);
    return { plate: normalized, status: 'error', info: null };
  }
}

async function hydrateFormFromPlate(input, form) {
  const plate = normalizePlate(input.value);
  if (!plate || plate.length < 4) {
    return;
  }

  const lookup = await fetchPlateInfo(plate);
  if (normalizePlate(input.value) !== plate) {
    return;
  }

  if (lookup.status === 'not-found') {
    showToast('No se encontró información automática. Complete los datos del vehículo manualmente.');
    return;
  }

  if (lookup.status !== 'success' || !lookup.info) {
    showToast('No fue posible consultar la patente. Puede completar los datos manualmente.');
    return;
  }

  const carField = form?.elements?.car;
  if (carField && !carField.value.trim()) {
    const brandModel = [lookup.info.brand, lookup.info.model].filter(Boolean).join(' ');
    if (brandModel) {
      carField.value = brandModel;
    }
  }

  if (form?.elements?.mileage && !form.elements.mileage.value.trim() && lookup.info.mileage != null) {
    form.elements.mileage.value = lookup.info.mileage;
  }
}

const seedOrders = [
  { id: 'OT-1048', plate: 'BT-KL-42', car: 'Toyota Corolla 2021', state: 'En reparación', key: 'repair', mechanic: 'María González', bay: 'Bahía 03', note: 'Cambio de pastillas de freno en progreso.', service: 'Mantenimiento preventivo', mileage: 64280, estimate: 'Hoy, 17:30', updated: 'Hoy, 11:42', timeline: [['09:10', 'Vehículo recepcionado', 'Checklist de ingreso completado'], ['10:05', 'Diagnóstico finalizado', 'Se detectó desgaste en pastillas delanteras'], ['11:42', 'Reparación en curso', 'Cambio de pastillas de freno en progreso']] },
  { id: 'OT-1045', plate: 'LK-PS-18', car: 'Kia Sportage 2020', mileage: 81700, state: 'Pruebas de calidad', key: 'quality', mechanic: 'Rodrigo Pérez', bay: 'Bahía 01', note: 'Revisión final de frenos y niveles.' },
  { id: 'OT-1041', plate: 'CF-RD-77', car: 'Mazda 3 2019', mileage: 93600, state: 'Listo para retiro', key: 'ready', mechanic: 'Nibaldo Soto', bay: 'Bahía 05', note: 'Vehículo listo. Cliente notificado por correo.' },
  { id: 'OT-1043', plate: 'JJ-HH-63', car: 'Suzuki Vitara 2022', mileage: 52400, state: 'En diagnóstico', key: 'diagnosis', mechanic: 'Carlos Muñoz', bay: 'Bahía 07', note: 'Escaneo inicial en proceso.' },
  { id: 'OT-1039', plate: 'PD-TX-29', car: 'Nissan Versa 2018', mileage: 108300, state: 'En reparación', key: 'repair', mechanic: 'María González', bay: 'Bahía 02', note: 'Reemplazo de correa programado.' }
];

const seedStateAgeHours = { 'OT-1048': 5, 'OT-1045': 2, 'OT-1041': 30, 'OT-1043': 6, 'OT-1039': 52 };
seedOrders.forEach(order => {
  order.stateSince = new Date(Date.now() - seedStateAgeHours[order.id] * 60 * 60 * 1000).toISOString();
});

let orders = [];
let activeFilter = 'all';
let sessionReady = false;

function loadLegacyOrders() {
  try {
    const storedOrders = localStorage.getItem('tallercontrol-orders');
    const stored = storedOrders ? JSON.parse(storedOrders) : seedOrders;
    return Array.isArray(stored) ? stored.map(normalizeStoredOrder) : seedOrders.map(normalizeStoredOrder);
  } catch (error) {
    return seedOrders.map(normalizeStoredOrder);
  }
}

function normalizeStoredOrder(order) {
  const mileage = Number(order.mileage);
  const createdAt = order.createdAt || new Date().toISOString();
  return {
    ...order,
    plate: normalizePlate(order.plate),
    brand: order.brand || String(order.car || '').split(' ')[0] || 'No informado',
    model: order.model || String(order.car || '').split(' ').slice(1).join(' ') || 'No informado',
    mileage: Number.isFinite(mileage) && mileage >= 0 ? mileage : null,
    trackingCode: order.trackingCode || order.id,
    createdAt,
    stateSince: order.stateSince || createdAt,
    bay: order.bay || 'Por asignar',
    timeline: Array.isArray(order.timeline) && order.timeline.length
      ? order.timeline
      : [['', 'Vehículo recepcionado', 'Checklist de ingreso completado']]
  };
}

const stateSequence = [
  { state: 'Recepcionado', key: 'diagnosis' },
  { state: 'En diagnóstico', key: 'diagnosis' },
  { state: 'En reparación', key: 'repair' },
  { state: 'Pruebas de calidad', key: 'quality' },
  { state: 'Listo para retiro', key: 'ready' }
];

function renderOrders() {
  const list = document.querySelector('#order-list');
  const visibleOrders = orders.filter(order => {
    if (activeFilter === 'waiting') return order.key === 'diagnosis';
    if (activeFilter === 'urgent') return order.key === 'repair';
    return true;
  });
  list.innerHTML = visibleOrders.map(order => {
    const index = orders.indexOf(order);
    return `
    <div class="order-row">
      <div class="order-id">${escapeHtml(order.id)}<small>${escapeHtml(order.bay)}</small></div>
      <div class="vehicle">${escapeHtml(order.plate)}<small>${escapeHtml(order.car)}</small></div>
      <span class="state ${escapeHtml(order.key)}">${escapeHtml(order.state)}</span>
      <div class="mechanic">${escapeHtml(order.mechanic)}</div>
      <div class="row-actions"><button class="detail-button" data-detail="${index}">Ver detalle</button><button class="row-menu" data-order="${index}" aria-label="Avanzar estado">→</button></div>
    </div>`;
  }).join('');
  document.querySelectorAll('.row-menu').forEach(button => button.addEventListener('click', () => advanceOrder(Number(button.dataset.order))));
  document.querySelectorAll('.detail-button').forEach(button => button.addEventListener('click', () => openOrder(Number(button.dataset.detail))));
  renderMetrics();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function renderMetrics() {
  const ready = orders.filter(order => order.state === 'Listo para retiro').length;
  const diagnosis = orders.filter(order => order.state === 'En diagnóstico').length;
  const occupied = new Set(orders.filter(order => order.bay && order.bay !== 'Por asignar').map(order => order.bay)).size;
  document.querySelector('#metric-active').textContent = String(orders.length - ready);
  document.querySelector('#metric-ready').textContent = String(ready);
  document.querySelector('#metric-diagnosis').textContent = String(diagnosis);
  document.querySelector('#metric-bays').textContent = String(Math.min(occupied, 8));
  document.querySelector('#metric-capacity').textContent = `${Math.round(Math.min(occupied, 8) / 8 * 100)}% de capacidad`;
  document.querySelector('#filter-all-count').textContent = String(orders.length);
  document.querySelector('#filter-waiting-count').textContent = String(orders.filter(order => order.key === 'diagnosis').length);
  document.querySelector('#filter-urgent-count').textContent = String(orders.filter(order => order.key === 'repair').length);
}

function renderCurrentDate() {
  document.querySelector('#current-date').textContent = new Date().toLocaleDateString('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).toLocaleUpperCase('es-CL');
}

async function persistOrderUpdate(orderId, changes) {
  const result = await authenticatedFetch(`/api/ordenes/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    body: JSON.stringify(changes)
  });
  const index = orders.findIndex(order => order.id === orderId);
  if (index !== -1) orders[index] = result.orden;
  renderOrders();
  return result.orden;
}

async function advanceOrder(index) {
  const order = orders[index];
  if (!order) return;
  const current = stateSequence.findIndex(item => item.state.toLowerCase() === order.state.toLowerCase());
  if (current < 0 || current >= stateSequence.length - 1) return;
  const next = stateSequence[Math.min(current + 1, stateSequence.length - 1)];
  try {
    await persistOrderUpdate(order.id, { estado: next.state });
    showToast(`${order.id} actualizado a ${next.state}`);
    if (next.state === 'Listo para retiro') showToast(`${order.id}: correo de retiro simulado enviado`);
  } catch (error) {
    showToast(error.message, 'No se pudo actualizar');
  }
}

function showToast(message, title = 'Estado actualizado') {
  const toast = document.querySelector('#toast');
  toast.querySelector('strong').textContent = title;
  toast.querySelector('small').textContent = message;
  toast.classList.add('show');
  window.clearTimeout(window.toastTimer);
  window.toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3200);
}

function showView(viewName) {
  document.querySelectorAll('.view').forEach(view => view.classList.remove('active-view'));
  document.querySelector(`#${viewName}-view`).classList.add('active-view');
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === viewName));
  const labels = { operations: 'Operación', tracker: 'Tracker cliente', reception: 'Nueva recepción', assistant: 'Asistente IA' };
  document.querySelector('#page-label').textContent = labels[viewName] || 'Operación';
  if (viewName === 'assistant') loadAssistantSuggestions();
}

function setLoginOpen(open) {
  if (!open && !sessionReady) return;
  const modal = document.querySelector('#login-modal');
  modal.classList.toggle('open', open);
  modal.setAttribute('aria-hidden', String(!open));
}

function updateLoginButton() {
  document.querySelector('#login-button small').textContent = sessionReady
    ? 'Administrador · Cerrar sesión'
    : 'Inicia sesión para continuar';
}

document.querySelectorAll('[data-view]').forEach(item => item.addEventListener('click', () => showView(item.dataset.view)));

document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => {
  activeFilter = button.textContent.includes('En espera') ? 'waiting' : button.textContent.includes('Urgentes') ? 'urgent' : 'all';
  document.querySelectorAll('.filter').forEach(filter => filter.classList.remove('active'));
  button.classList.add('active');
  renderOrders();
}));

let selectedOrderIndex = null;

function openOrder(index) {
  selectedOrderIndex = index;
  const order = orders[index];
  document.querySelector('#modal-title').textContent = `${order.id} · ${order.plate}`;
  document.querySelector('#modal-summary').innerHTML = `<strong>${escapeHtml(order.car)}</strong><span>Seguimiento: ${escapeHtml(order.trackingCode || order.id)}</span><span>${escapeHtml(order.service || 'Servicio automotriz')} · ${escapeHtml(order.mechanic)} · ${escapeHtml(order.bay)}</span>`;
  document.querySelector('#modal-state').value = order.state;
  document.querySelector('#modal-bay').value = order.bay;
  document.querySelector('#modal-note').value = order.note;
  document.querySelector('#evidence-preview').innerHTML = order.evidence ? '<span>✓ Foto de diagnóstico adjunta</span>' : '';
  document.querySelector('#order-modal').classList.add('open');
  document.querySelector('#order-modal').setAttribute('aria-hidden', 'false');
}

function closeOrder() {
  document.querySelector('#order-modal').classList.remove('open');
  document.querySelector('#order-modal').setAttribute('aria-hidden', 'true');
}

document.querySelector('#save-order').addEventListener('click', async () => {
  const order = orders[selectedOrderIndex];
  if (!order) return;
  const newState = document.querySelector('#modal-state').value;
  const newNote = document.querySelector('#modal-note').value.trim() || order.note;
  try {
    await persistOrderUpdate(order.id, {
      estado: newState,
      bahia: document.querySelector('#modal-bay').value.trim(),
      observacion: newNote,
      evidencia: Boolean(document.querySelector('#evidence-preview').textContent)
    });
    renderCurrentDate();
    closeOrder();
    showToast(newState === 'Listo para retiro' ? `${order.id}: correo de retiro simulado enviado` : `${order.id} actualizado correctamente`);
  } catch (error) {
    showToast(error.message, 'No se pudo guardar');
  }
});

document.querySelector('#add-evidence').addEventListener('click', () => {
  document.querySelector('#evidence-preview').innerHTML = '<span>✓ Foto de diagnóstico adjunta · frenos-delanteros.jpg</span>';
});
document.querySelector('#close-modal').addEventListener('click', closeOrder);
document.querySelector('#cancel-modal').addEventListener('click', closeOrder);
document.querySelector('#login-button').addEventListener('click', () => {
  if (!sessionReady) {
    setLoginOpen(true);
    return;
  }
  sessionStorage.removeItem('tallercontrol-session');
  sessionReady = false;
  updateLoginButton();
  orders = [];
  renderOrders();
  setLoginOpen(true);
});
document.querySelector('#close-login').addEventListener('click', () => setLoginOpen(false));

const assistantHistory = [];

function assistantContext() {
  const now = Date.now();
  return {
    ordenes: orders.map(order => {
      const stateSince = Date.parse(order.stateSince || order.createdAt) || now;
      const yearMatch = String(order.car || '').match(/\b(19|20)\d{2}\b/);
      return {
        ref: order.id,
        vehiculo: [order.brand, order.model].filter(Boolean).join(' ').replace(/\b(19|20)\d{2}\b/, '').trim(),
        anio: yearMatch ? Number(yearMatch[0]) : null,
        estado: order.state,
        servicio: order.service || '',
        kilometraje: order.mileage !== null && order.mileage !== undefined && Number.isFinite(Number(order.mileage))
          ? Number(order.mileage)
          : null,
        bahia: order.bay || '',
        responsable: order.mechanic || '',
        horasEnEstado: Math.max(0, (now - stateSince) / 3600000)
      };
    })
  };
}

async function authenticatedFetch(url, options = {}) {
  const token = sessionStorage.getItem('tallercontrol-session');
  if (!token) {
    setLoginOpen(true);
    throw new Error('Inicia sesión para continuar.');
  }
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    sessionStorage.removeItem('tallercontrol-session');
    sessionReady = false;
    updateLoginButton();
    orders = [];
    renderOrders();
    setLoginOpen(true);
    throw new Error('Tu sesión terminó. Inicia sesión para continuar.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'No fue posible completar la solicitud.');
  return data;
}

async function loadOrdersFromServer() {
  await authenticatedFetch('/api/ordenes/migrar', {
    method: 'POST',
    body: JSON.stringify({ ordenes: loadLegacyOrders() })
  });
  const data = await authenticatedFetch('/api/ordenes');
  if (!Array.isArray(data.ordenes)) throw new Error('El servidor devolvió una lista de órdenes inválida.');
  orders = data.ordenes;
  localStorage.removeItem('tallercontrol-orders');
  renderOrders();
  renderCurrentDate();
}

async function initializeSession() {
  updateLoginButton();
  if (!sessionStorage.getItem('tallercontrol-session')) {
    setLoginOpen(true);
    return;
  }
  try {
    await loadOrdersFromServer();
    sessionReady = true;
    updateLoginButton();
    setLoginOpen(false);
    if (document.querySelector('#assistant-view').classList.contains('active-view')) loadAssistantSuggestions();
  } catch (error) {
    sessionStorage.removeItem('tallercontrol-session');
    sessionReady = false;
    updateLoginButton();
    orders = [];
    renderOrders();
    setLoginOpen(true);
    document.querySelector('#login-error').textContent = error.message;
  }
}

document.querySelector('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const errorOutput = document.querySelector('#login-error');
  errorOutput.textContent = '';
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: form.elements.correo.value, clave: form.elements.clave.value })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No fue posible iniciar sesión.');
    sessionStorage.setItem('tallercontrol-session', data.token);
    await loadOrdersFromServer();
    sessionReady = true;
    updateLoginButton();
    setLoginOpen(false);
    form.elements.clave.value = '';
    if (document.querySelector('#assistant-view').classList.contains('active-view')) loadAssistantSuggestions();
  } catch (error) {
    sessionStorage.removeItem('tallercontrol-session');
    sessionReady = false;
    updateLoginButton();
    errorOutput.textContent = error.message;
  }
});

function appendAssistantMessage(text, source, kind) {
  const message = document.createElement('div');
  message.className = `assistant-message${kind ? ` ${kind}` : ''}`;
  const content = document.createElement('p');
  content.textContent = text;
  message.append(content);
  if (source) {
    const badge = document.createElement('span');
    badge.className = 'assistant-source';
    badge.textContent = source;
    message.append(badge);
  }
  const messages = document.querySelector('#assistant-messages');
  messages.append(message);
  messages.scrollTop = messages.scrollHeight;
}

async function askAssistant(question) {
  appendAssistantMessage(question, '', 'user-message');
  document.querySelector('#assistant-typing').hidden = false;
  try {
    const data = await authenticatedFetch('/api/asistente', {
      method: 'POST',
      body: JSON.stringify({ pregunta: question, historial: assistantHistory.slice(-6), contexto: assistantContext() })
    });
    assistantHistory.push({ role: 'user', content: question }, { role: 'assistant', content: data.respuesta });
    assistantHistory.splice(0, Math.max(0, assistantHistory.length - 6));
    appendAssistantMessage(data.respuesta, data.fuente === 'llm' ? 'IA generativa' : 'Motor de reglas local (respaldo)');
  } catch (error) {
    appendAssistantMessage(error.message, '');
  } finally {
    document.querySelector('#assistant-typing').hidden = true;
  }
}

document.querySelector('#assistant-form').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.querySelector('#assistant-question');
  const question = input.value.trim();
  if (!question) return;
  input.value = '';
  askAssistant(question);
});

document.querySelectorAll('.assistant-chips button').forEach(button => {
  button.addEventListener('click', () => askAssistant(button.textContent));
});

async function loadAssistantSuggestions() {
  try {
    const data = await authenticatedFetch('/api/sugerencias', {
      method: 'POST',
      body: JSON.stringify({ contexto: assistantContext() })
    });
    const alerts = document.querySelector('#assistant-alerts');
    alerts.textContent = '';
    (data.alertas.length ? data.alertas : ['No hay alertas operativas según los umbrales configurados.']).forEach(text => {
      const item = document.createElement('li');
      item.textContent = text;
      alerts.append(item);
    });
    const maintenance = document.querySelector('#assistant-maintenance');
    maintenance.textContent = '';
    const recommendations = data.mantenciones.flatMap(item => item.sugerencias.map(text => `${item.ref} · ${item.vehiculo}: ${text}`));
    (recommendations.length ? recommendations : ['Sin kilometraje disponible para sugerencias.']).slice(0, 8).forEach(text => {
      const item = document.createElement('li');
      item.textContent = text;
      maintenance.append(item);
    });
  } catch (error) {
    document.querySelector('#assistant-alerts').textContent = error.message;
    document.querySelector('#assistant-maintenance').textContent = 'Inicia sesión para consultar recomendaciones.';
  }
}

document.querySelector('#price-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const output = document.querySelector('#price-result');
  output.textContent = 'Calculando…';
  try {
    const result = await authenticatedFetch('/api/precio-sugerido', {
      method: 'POST',
      body: JSON.stringify({
        servicio: form.elements.servicio.value,
        marca: form.elements.marca.value,
        modelo: form.elements.modelo.value,
        anio: Number(form.elements.anio.value),
        kilometraje: Number(form.elements.kilometraje.value)
      })
    });
    output.textContent = `Rango: ${result.rango.min.toLocaleString('es-CL')}–${result.rango.max.toLocaleString('es-CL')} ${result.rango.moneda}. ${result.factores.join(' ')} ${result.aviso}`;
  } catch (error) {
    output.textContent = error.message;
  }
});

document.querySelector('#reset-demo').addEventListener('click', async () => {
  try {
    const data = await authenticatedFetch('/api/ordenes/restablecer', {
      method: 'POST',
      body: JSON.stringify({ ordenes: seedOrders })
    });
    orders = data.ordenes;
    renderOrders();
    renderCurrentDate();
    showToast('Datos de demostración restablecidos.');
  } catch (error) {
    showToast(error.message, 'No se pudo restablecer');
  }
});

document.querySelector('#reception-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const plate = normalizePlate(form.elements.plate.value);
  const customerFields = form.querySelectorAll('input');
  const customerName = customerFields[0].value.trim();
  const rut = customerFields[1].value.trim();
  const phone = customerFields[2].value.trim();
  const email = customerFields[3].value.trim();
  const car = form.elements.car.value.trim();
  const mileage = Number(form.elements.mileage.value.replace(/[^\d.-]/g, ''));
  if (!plate || !Number.isInteger(mileage) || mileage < 0) {
    showToast('El kilometraje debe ser un número entero igual o mayor que cero');
    return;
  }
  if (orders.some(order => normalizePlate(order.plate) === plate)) {
    showToast('La patente ya tiene una orden activa');
    return;
  }

  const lookup = lastPlateLookup.plate === plate
    ? lastPlateLookup
    : await fetchPlateInfo(plate);
  const resolvedCar = car || (lookup.status === 'success' && lookup.info
    ? [lookup.info.brand, lookup.info.model].filter(Boolean).join(' ')
    : '');
  const carParts = (resolvedCar || car).split(/\s+/);
  const brand = carParts.shift() || 'No informado';
  const model = carParts.join(' ') || 'No informado';
  try {
    const data = await authenticatedFetch('/api/ordenes', {
      method: 'POST',
      body: JSON.stringify({
        patente: plate,
        vehiculo: resolvedCar || 'Vehículo sin registro',
        servicio: form.elements.service.value,
        kilometraje: mileage,
        observacion: form.elements.observations.value.trim(),
        cliente: { nombre: customerName, rut, telefono: phone, correo: email },
        marca: brand,
        modelo: model
      })
    });
    orders.unshift(data.orden);
    renderOrders();
    renderCurrentDate();
    showView('operations');
    showToast(`${data.orden.id} creada correctamente. Código: ${data.orden.trackingCode}`);
  } catch (error) {
    showToast(error.message, 'No se pudo crear la orden');
  }
});

const receptionPlateInput = document.querySelector('#reception-form input[name="plate"]');
if (receptionPlateInput) {
  receptionPlateInput.addEventListener('input', () => {
    const plate = normalizePlate(receptionPlateInput.value);
    if (plate !== lastPlateLookup.plate) {
      lastPlateLookup = { plate, status: 'idle', info: null };
      const form = receptionPlateInput.form;
      if (form?.elements?.car) {
        form.elements.car.value = '';
      }
      if (form?.elements?.mileage) {
        form.elements.mileage.value = '';
      }
    }
  });
  receptionPlateInput.addEventListener('blur', () => {
    const form = document.querySelector('#reception-form');
    hydrateFormFromPlate(receptionPlateInput, form);
  });
}

renderOrders();
renderCurrentDate();
initializeSession();
