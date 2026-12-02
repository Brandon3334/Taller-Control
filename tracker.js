const stateSequence = [
  'Recepcionado',
  'En diagnóstico',
  'En reparación',
  'Pruebas de calidad',
  'Listo para retiro'
];

function normalize(value) {
  return String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function normalizeCode(value) {
  return String(value || '').replace(/[^a-zA-Z0-9-]/g, '').toUpperCase();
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

function renderOrder(order) {
  const result = document.querySelector('#tracker-result');
  const progress = Math.max(1, stateSequence.indexOf(order.state) + 1);
  const percent = progress === stateSequence.length ? 100 : progress * 20;
  const timelineData = order.timeline || [['Ahora', 'Estado actualizado', order.note]];
  const timeline = timelineData.map((item, index) => `
    <div class="timeline-item ${index === timelineData.length - 1 ? 'latest' : ''}">
      <span class="timeline-time">${escapeHtml(item[0])}</span>
      <span class="timeline-marker">${index === timelineData.length - 1 ? '●' : '✓'}</span>
      <div><b>${escapeHtml(item[1])}</b><small>${escapeHtml(item[2])}</small></div>
    </div>`).join('');
  const points = stateSequence.map((state, index) => {
    const status = index + 1 < progress ? 'done' : index + 1 === progress ? 'current' : '';
    return `<span class="${status}">${escapeHtml(state.replace('Listo para retiro', 'Retiro'))}</span>`;
  }).join('');

  result.style.display = 'block';
  result.innerHTML = `
    <div class="result-car"><div><small>${escapeHtml(order.id)} · ${escapeHtml(order.plate)}</small><h3>${escapeHtml(order.car)}</h3><span class="vehicle-meta">${escapeHtml(order.service || 'Servicio automotriz')} · ${escapeHtml(order.mileage || 'Kilometraje registrado')}</span></div><span class="result-status">${escapeHtml(order.state)}</span></div>
    <div class="progress-summary"><strong>${percent}%</strong><span>avance estimado</span></div>
    <div class="progress-track"><span style="width:${percent}%"></span></div>
    <div class="progress-points">${points}</div>
    <div class="tracker-details"><div><small>ENTREGA ESTIMADA</small><b>${escapeHtml(order.estimate || 'Por confirmar')}</b></div><div><small>RESPONSABLE</small><b>${escapeHtml(order.mechanic)}</b></div><div><small>ÚLTIMA ACTUALIZACIÓN</small><b>${escapeHtml(order.updated || 'Hoy')}</b></div></div>
    <div class="note-box"><b>Mensaje del equipo técnico</b>${escapeHtml(order.note)}</div>
    <div class="public-timeline"><div class="timeline-heading"><b>Bitácora del servicio</b><span>Visible para el cliente</span></div>${timeline}</div>`;
}

document.querySelector('#tracker-form').addEventListener('submit', async event => {
  event.preventDefault();
  const plate = normalize(document.querySelector('#plate-input').value);
  const code = normalizeCode(document.querySelector('#code-input').value);
  const result = document.querySelector('#tracker-result');
  result.style.display = 'block';
  result.textContent = 'Consultando el estado de la orden…';
  try {
    const response = await fetch(`/api/tracker?patente=${encodeURIComponent(plate)}&codigo=${encodeURIComponent(code)}`, {
      headers: { Accept: 'application/json' }
    });
    const data = await response.json();
    if (response.status === 404) {
      result.innerHTML = '<div class="note-box error-note"><b>No encontramos esa orden</b>Revisa la patente y el código entregado por el taller.</div>';
      return;
    }
    if (!response.ok) throw new Error(data.error || 'No fue posible consultar la orden.');
    renderOrder(data.orden);
  } catch (error) {
    result.style.display = 'block';
    result.textContent = error.message;
  }
});
