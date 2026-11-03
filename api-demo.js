const form = document.querySelector('#api-form');
const plateInput = document.querySelector('#api-plate');
const responseOutput = document.querySelector('#api-response');
const statusOutput = document.querySelector('#api-status');

form.addEventListener('submit', async event => {
  event.preventDefault();
  const plate = plateInput.value.trim().toUpperCase();
  statusOutput.textContent = 'Consultando endpoint...';
  statusOutput.className = 'api-status loading';

  try {
    const response = await fetch(`/api/patentes?patente=${encodeURIComponent(plate)}`);
    const data = await response.json();
    responseOutput.textContent = JSON.stringify(data, null, 2);
    statusOutput.textContent = response.ok ? 'Consulta completada correctamente' : 'La consulta devolvió un error';
    statusOutput.className = `api-status ${response.ok ? 'success' : 'failure'}`;
  } catch (error) {
    responseOutput.textContent = JSON.stringify({ error: 'No se pudo conectar con el servidor local.' }, null, 2);
    statusOutput.textContent = 'Servidor no disponible';
    statusOutput.className = 'api-status failure';
  }
});
