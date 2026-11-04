const plateApiConfig = {
  enabled: true,
  baseUrl: 'http://localhost:3000/api',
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
  { id: 'OT-1048', plate: 'BT-KL-42', car: 'Toyota Corolla 2021', state: 'En reparación', key: 'repair', mechanic: 'María González', bay: 'Bahía 03', note: 'Cambio de pastillas de freno en progreso.', service: 'Mantenimiento preventivo', mileage: '64.280 km', estimate: 'Hoy, 17:30', updated: 'Hoy, 11:42', timeline: [['09:10', 'Vehículo recepcionado', 'Checklist de ingreso completado'], ['10:05', 'Diagnóstico finalizado', 'Se detectó desgaste en pastillas delanteras'], ['11:42', 'Reparación en curso', 'Cambio de pastillas de freno en progreso']] },
  { id: 'OT-1045', plate: 'LK-PS-18', car: 'Kia Sportage 2020', state: 'Pruebas de calidad', key: 'quality', mechanic: 'Rodrigo Pérez', bay: 'Bahía 01', note: 'Revisión final de frenos y niveles.' },
  { id: 'OT-1041', plate: 'CF-RD-77', car: 'Mazda 3 2019', state: 'Listo para retiro', key: 'ready', mechanic: 'Nibaldo Soto', bay: 'Bahía 05', note: 'Vehículo listo. Cliente notificado por correo.' },
  { id: 'OT-1043', plate: 'JJ-HH-63', car: 'Suzuki Vitara 2022', state: 'En diagnóstico', key: 'diagnosis', mechanic: 'Carlos Muñoz', bay: 'Bahía 07', note: 'Escaneo inicial en proceso.' },
  { id: 'OT-1039', plate: 'PD-TX-29', car: 'Nissan Versa 2018', state: 'En reparación', key: 'repair', mechanic: 'María González', bay: 'Bahía 02', note: 'Reemplazo de correa programado.' }
];

let orders = loadOrders();
let activeFilter = 'all';

function loadOrders() {
  try {
    const storedOrders = localStorage.getItem('tallercontrol-orders');
    const stored = storedOrders ? JSON.parse(storedOrders) : seedOrders;
    return stored.map(normalizeStoredOrder);
  } catch (error) {
    return seedOrders.map(normalizeStoredOrder);
  }
}

function normalizeStoredOrder(order) {
  const mileage = Number(order.mileage);
  return {
    ...order,
    plate: normalizePlate(order.plate),
    brand: order.brand || String(order.car || '').split(' ')[0] || 'No informado',
    model: order.model || String(order.car || '').split(' ').slice(1).join(' ') || 'No informado',
    mileage: Number.isFinite(mileage) && mileage >= 0 ? mileage : null,
    trackingCode: order.trackingCode || order.id,
    createdAt: order.createdAt || new Date().toISOString(),
    bay: order.bay || 'Por asignar',
    timeline: Array.isArray(order.timeline) && order.timeline.length
      ? order.timeline
      : [['', 'Vehículo recepcionado', 'Checklist de ingreso completado']]
  };
}

function createTrackingCode() {
  let trackingCode;
  do {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    trackingCode = `TC-${new Date().getFullYear()}-${suffix}`;
  } while (orders.some(order => order.trackingCode === trackingCode));
  return trackingCode;
}

function saveOrders() {
  localStorage.setItem('tallercontrol-orders', JSON.stringify(orders));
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
      <div class="order-id">${order.id}<small>${order.bay}</small></div>
      <div class="vehicle">${order.plate}<small>${order.car}</small></div>
      <span class="state ${order.key}">${order.state}</span>
      <div class="mechanic">${order.mechanic}</div>
      <div class="row-actions"><button class="detail-button" data-detail="${index}">Ver detalle</button><button class="row-menu" data-order="${index}" aria-label="Avanzar estado">→</button></div>
    </div>`;
  }).join('');
  document.querySelectorAll('.row-menu').forEach(button => button.addEventListener('click', () => advanceOrder(Number(button.dataset.order))));
  document.querySelectorAll('.detail-button').forEach(button => button.addEventListener('click', () => openOrder(Number(button.dataset.detail))));
}

function advanceOrder(index) {
  const order = orders[index];
  const current = stateSequence.findIndex(item => item.state.toLowerCase() === order.state.toLowerCase());
  const next = stateSequence[Math.min(current + 1, stateSequence.length - 1)];
  order.state = next.state;
  order.key = next.key;
  order.updated = 'Ahora';
  order.timeline = [...(order.timeline || []), ['Ahora', next.state, order.note]];
  saveOrders();
  renderOrders();
  showToast(`${order.id} actualizado a ${order.state}`);
  if (order.state === 'Listo para retiro') showToast(`${order.id}: correo de retiro simulado enviado`);
}

function showToast(message) {
  const toast = document.querySelector('#toast');
  toast.querySelector('strong').textContent = 'Estado actualizado';
  toast.querySelector('small').textContent = message;
  toast.classList.add('show');
  window.clearTimeout(window.toastTimer);
  window.toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3200);
}

function showView(viewName) {
  document.querySelectorAll('.view').forEach(view => view.classList.remove('active-view'));
  document.querySelector(`#${viewName}-view`).classList.add('active-view');
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === viewName));
  document.querySelector('#page-label').textContent = viewName === 'operations' ? 'Operación' : viewName === 'tracker' ? 'Tracker cliente' : 'Nueva recepción';
}

document.querySelectorAll('[data-view]').forEach(item => item.addEventListener('click', () => showView(item.dataset.view)));

document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => {
  activeFilter = button.textContent.includes('En espera') ? 'waiting' : button.textContent.includes('Urgentes') ? 'urgent' : 'all';
  document.querySelectorAll('.filter').forEach(filter => filter.classList.remove('active'));
  button.classList.add('active');
  renderOrders();
}));

const trackerForm = document.querySelector('#tracker-form');
if (trackerForm) trackerForm.addEventListener('submit', event => {
  event.preventDefault();
  const plate = document.querySelector('#plate-input').value.trim().toUpperCase();
  const code = document.querySelector('#code-input').value.trim().toUpperCase();
  const order = orders.find(item => item.plate === plate && item.id === code);
  const result = document.querySelector('#tracker-result');
  result.style.display = 'block';
  if (!order) {
    result.innerHTML = '<div class="note-box error-note"><b>No encontramos esa orden</b>Revisa la patente y el código entregado por el taller.</div>';
    return;
  }
  const progress = Math.max(1, stateSequence.findIndex(item => item.state.toLowerCase() === order.state.toLowerCase()) + 1);
  const percent = progress === 5 ? 100 : progress * 20;
  const timelineData = order.timeline || [['11:42', 'Estado actualizado', order.note]];
  const timeline = timelineData.map((item, index) => `<div class="timeline-item ${index === timelineData.length - 1 ? 'latest' : ''}"><span class="timeline-time">${item[0]}</span><span class="timeline-marker">${index === timelineData.length - 1 ? '●' : '✓'}</span><div><b>${item[1]}</b><small>${item[2]}</small></div></div>`).join('');
  result.innerHTML = `<div class="result-car"><div><small>${order.id} · ${order.plate}</small><h3>${order.car}</h3><span class="vehicle-meta">${order.service || 'Servicio automotriz'} · ${order.mileage || 'Kilometraje registrado'}</span></div><span class="result-status">${order.state}</span></div><div class="progress-summary"><strong>${percent}%</strong><span>avance estimado</span></div><div class="progress-track"><span style="width:${percent}%"></span></div><div class="progress-points"><span class="done">Recepción</span><span class="${progress > 1 ? 'done' : ''}">Diagnóstico</span><span class="${progress > 2 ? 'done' : progress === 2 ? 'current' : ''}">Reparación</span><span class="${progress > 3 ? 'done' : progress === 3 ? 'current' : ''}">Calidad</span><span class="${progress === 5 ? 'current' : ''}">Retiro</span></div><div class="tracker-details"><div><small>ENTREGA ESTIMADA</small><b>${order.estimate || 'Por confirmar'}</b></div><div><small>RESPONSABLE</small><b>${order.mechanic}</b></div><div><small>ÚLTIMA ACTUALIZACIÓN</small><b>${order.updated || 'Hoy'}</b></div></div><div class="note-box"><b>Mensaje del equipo técnico</b>${order.note}</div><div class="public-timeline"><div class="timeline-heading"><b>Bitácora del servicio</b><span>Visible para el cliente</span></div>${timeline}</div>`;
});

let selectedOrderIndex = null;

function openOrder(index) {
  selectedOrderIndex = index;
  const order = orders[index];
  document.querySelector('#modal-title').textContent = `${order.id} · ${order.plate}`;
  document.querySelector('#modal-summary').innerHTML = `<strong>${order.car}</strong><span>Seguimiento: ${order.trackingCode || order.id}</span><span>${order.service || 'Servicio automotriz'} · ${order.mechanic} · ${order.bay}</span>`;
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

document.querySelector('#save-order').addEventListener('click', () => {
  const order = orders[selectedOrderIndex];
  const newState = document.querySelector('#modal-state').value;
  const newNote = document.querySelector('#modal-note').value.trim() || order.note;
  order.state = newState;
  order.key = stateSequence.find(item => item.state === newState).key;
  order.bay = document.querySelector('#modal-bay').value.trim() || order.bay;
  order.note = newNote;
  order.updated = 'Ahora';
  order.evidence = Boolean(document.querySelector('#evidence-preview').innerHTML);
  order.timeline = [...(order.timeline || []), ['Ahora', newState, newNote]];
  saveOrders();
  renderOrders();
  closeOrder();
  showToast(newState === 'Listo para retiro' ? `${order.id}: correo de retiro simulado enviado` : `${order.id} actualizado correctamente`);
});

document.querySelector('#add-evidence').addEventListener('click', () => {
  document.querySelector('#evidence-preview').innerHTML = '<span>✓ Foto de diagnóstico adjunta · frenos-delanteros.jpg</span>';
});
document.querySelector('#close-modal').addEventListener('click', closeOrder);
document.querySelector('#cancel-modal').addEventListener('click', closeOrder);
document.querySelector('#login-button').addEventListener('click', () => document.querySelector('#login-modal').classList.add('open'));
document.querySelector('#close-login').addEventListener('click', () => { document.querySelector('#login-modal').classList.remove('open'); showToast('Sesión demo iniciada correctamente'); });

document.querySelector('#reception-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const plate = normalizePlate(form.elements.plate.value);
  const formInputs = form.querySelectorAll('input');
  const customerName = formInputs[0].value.trim();
  const rut = formInputs[1].value.trim();
  const phone = formInputs[2].value.trim();
  const email = formInputs[3].value.trim();
  const car = form.elements.car.value.trim();
  const carParts = car.split(/\s+/);
  const brand = carParts.shift() || 'No informado';
  const model = carParts.join(' ') || 'No informado';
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

  const nextNumber = Math.max(...orders.map(order => Number(order.id.replace('OT-', ''))), 1048) + 1;
  const newOrder = { id: `OT-${nextNumber}`, plate, car: resolvedCar || 'Vehículo sin registro', state: 'Recepcionado', key: 'diagnosis', mechanic: 'Sin asignar', bay: 'Por asignar', note: form.elements.observations.value.trim() || 'Recepción registrada. Pendiente de asignación técnica.', service: form.elements.service.value, mileage: form.elements.mileage.value.trim(), estimate: 'Por confirmar', updated: 'Ahora', timeline: [['Ahora', 'Vehículo recepcionado', 'Checklist de ingreso completado']] };
  const createdAt = new Date().toISOString();
  newOrder.trackingCode = createTrackingCode();
  newOrder.customerName = customerName;
  newOrder.rut = rut;
  newOrder.phone = phone;
  newOrder.email = email;
  newOrder.brand = brand;
  newOrder.model = model;
  newOrder.car = car || resolvedCar || 'Vehículo sin registro';
  newOrder.mileage = mileage;
  newOrder.createdAt = createdAt;
  newOrder.updated = createdAt;
  newOrder.timeline = [[createdAt, 'Vehículo recepcionado', 'Checklist de ingreso completado']];
  orders.unshift(newOrder);
  saveOrders();
  renderOrders();
  showView('operations');
  showToast(`${newOrder.id} creada correctamente. Código: ${newOrder.trackingCode}`);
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
