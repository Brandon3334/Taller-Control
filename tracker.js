const stateSequence = [
  'Recepcionado',
  'En diagnóstico',
  'En reparación',
  'Pruebas de calidad',
  'Listo para retiro'
];

const seedOrders = [
  {
    id: 'OT-1048',
    plate: 'BT-KL-42',
    car: 'Toyota Corolla 2021',
    state: 'En reparación',
    mechanic: 'María González',
    note: 'Cambio de pastillas de freno en progreso.',
    service: 'Mantenimiento preventivo',
    mileage: '64.280 km',
    estimate: 'Hoy, 17:30',
    updated: 'Hoy, 11:42',
    timeline: [
      ['09:10', 'Vehículo recepcionado', 'Checklist de ingreso completado'],
      ['10:05', 'Diagnóstico finalizado', 'Se detectó desgaste en pastillas delanteras'],
      ['11:42', 'Reparación en curso', 'Cambio de pastillas de freno en progreso']
    ]
  },
  { id: 'OT-1045', plate: 'LK-PS-18', car: 'Kia Sportage 2020', state: 'Pruebas de calidad', mechanic: 'Rodrigo Pérez', note: 'Revisión final de frenos y niveles.' },
  { id: 'OT-1041', plate: 'CF-RD-77', car: 'Mazda 3 2019', state: 'Listo para retiro', mechanic: 'Nibaldo Soto', note: 'Vehículo listo. Cliente notificado por correo.' },
  { id: 'OT-1043', plate: 'JJ-HH-63', car: 'Suzuki Vitara 2022', state: 'En diagnóstico', mechanic: 'Carlos Muñoz', note: 'Escaneo inicial en proceso.' },
  { id: 'OT-1039', plate: 'PD-TX-29', car: 'Nissan Versa 2018', state: 'En reparación', mechanic: 'María González', note: 'Reemplazo de correa programado.' }
];

function normalize(value) {
  return String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function loadOrders() {
  try {
    const stored = localStorage.getItem('tallercontrol-orders');
    return stored ? JSON.parse(stored) : seedOrders;
  } catch (error) {
    return seedOrders;
  }
}

function renderOrder(order) {
  const result = document.querySelector('#tracker-result');
  const progress = Math.max(1, stateSequence.indexOf(order.state) + 1);
  const percent = progress === stateSequence.length ? 100 : progress * 20;
  const timelineData = order.timeline || [['Ahora', 'Estado actualizado', order.note]];
  const timeline = timelineData.map((item, index) => `
    <div class="timeline-item ${index === timelineData.length - 1 ? 'latest' : ''}">
      <span class="timeline-time">${item[0]}</span>
      <span class="timeline-marker">${index === timelineData.length - 1 ? '●' : '✓'}</span>
      <div><b>${item[1]}</b><small>${item[2]}</small></div>
    </div>`).join('');
  const points = stateSequence.map((state, index) => {
    const status = index + 1 < progress ? 'done' : index + 1 === progress ? 'current' : '';
    return `<span class="${status}">${state.replace('Listo para retiro', 'Retiro')}</span>`;
  }).join('');

  result.style.display = 'block';
  result.innerHTML = `
    <div class="result-car"><div><small>${order.id} · ${order.plate}</small><h3>${order.car}</h3><span class="vehicle-meta">${order.service || 'Servicio automotriz'} · ${order.mileage || 'Kilometraje registrado'}</span></div><span class="result-status">${order.state}</span></div>
    <div class="progress-summary"><strong>${percent}%</strong><span>avance estimado</span></div>
    <div class="progress-track"><span style="width:${percent}%"></span></div>
    <div class="progress-points">${points}</div>
    <div class="tracker-details"><div><small>ENTREGA ESTIMADA</small><b>${order.estimate || 'Por confirmar'}</b></div><div><small>RESPONSABLE</small><b>${order.mechanic}</b></div><div><small>ÚLTIMA ACTUALIZACIÓN</small><b>${order.updated || 'Hoy'}</b></div></div>
    <div class="note-box"><b>Mensaje del equipo técnico</b>${order.note}</div>
    <div class="public-timeline"><div class="timeline-heading"><b>Bitácora del servicio</b><span>Visible para el cliente</span></div>${timeline}</div>`;
}

document.querySelector('#tracker-form').addEventListener('submit', event => {
  event.preventDefault();
  const plate = normalize(document.querySelector('#plate-input').value);
  const code = normalize(document.querySelector('#code-input').value);
  const order = loadOrders().find(item => normalize(item.plate) === plate && normalize(item.id) === code);
  const result = document.querySelector('#tracker-result');
  if (!order) {
    result.style.display = 'block';
    result.innerHTML = '<div class="note-box error-note"><b>No encontramos esa orden</b>Revisa la patente y el código entregado por el taller.</div>';
    return;
  }
  renderOrder(order);
});
