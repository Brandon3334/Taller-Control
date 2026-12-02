const catalogPrices = require('./prices');
const history = require('./historial-demo');

const VALID_STATES = [
  'Recepcionado',
  'En diagnóstico',
  'En reparación',
  'Pruebas de calidad',
  'Listo para retiro'
];
const THRESHOLDS = {
  diagnosis: 4,
  repair: 48,
  ready: 24,
  unassigned: 2
};

function normalize(value) {
  return String(value || '').toLocaleLowerCase('es-CL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function scoreKeywords(text, keywords) {
  return keywords.reduce((score, keyword) => score + (text.includes(normalize(keyword)) ? 1 : 0), 0);
}

function stateCounts(orders) {
  return VALID_STATES.reduce((result, state) => {
    result[state] = orders.filter(order => order.estado === state).length;
    return result;
  }, {});
}

function occupancy(orders) {
  const occupiedBays = new Set(orders
    .filter(order => order.bahia && normalize(order.bahia) !== 'por asignar')
    .map(order => normalize(order.bahia)));
  return { ocupadas: Math.min(occupiedBays.size, 8), libres: Math.max(0, 8 - occupiedBays.size), total: 8 };
}

function matchesVehicle(visit, vehicle) {
  return normalize(visit.vehiculo.marca) === normalize(vehicle.marca)
    && normalize(visit.vehiculo.modelo) === normalize(vehicle.modelo)
    && Number(visit.vehiculo.anio) === Number(vehicle.anio);
}

function visitsFor(vehicle) {
  return history.filter(visit => matchesVehicle(visit, vehicle));
}

function median(values) {
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

function getServicePrice(service, vehicle = {}, priceHistory = [], customerVisits = priceHistory) {
  const records = priceHistory.filter(visit => normalize(visit.servicio) === normalize(service));
  const amounts = records.map(visit => Number(visit.montoCLP)).filter(Number.isFinite).sort((a, b) => a - b);
  const fromHistory = amounts.length >= 3;
  const base = fromHistory ? median(amounts) : catalogPrices[service];
  const factors = [];
  let multiplier = 1;
  const currentYear = new Date().getFullYear();
  if (Number(vehicle.anio) > 0 && currentYear - Number(vehicle.anio) > 8) {
    multiplier *= 1.1;
    factors.push('Vehículo de más de 8 años: posible mayor complejidad (+10%).');
  }
  if (Number(vehicle.kilometraje) > 100000) {
    multiplier *= 1.08;
    factors.push('Kilometraje superior a 100.000 km: posible desgaste adicional (+8%).');
  }
  if (/\b(suv|sportage|vitara|camioneta|pickup|4x4)\b/i.test(String(vehicle.modelo || ''))) {
    multiplier *= 1.12;
    factors.push('Segmento SUV/camioneta: mayor tamaño o insumos (+12%).');
  }
  if (customerVisits.length >= 3) {
    factors.push(`Cliente frecuente: ${customerVisits.length} visitas; evaluar fidelización opcional.`);
  }
  if (!factors.length) factors.push('Sin ajustes adicionales por antigüedad, kilometraje o segmento.');
  return {
    rango: {
      min: Math.round(base * multiplier * 0.9 / 1000) * 1000,
      max: Math.round(base * multiplier * 1.15 / 1000) * 1000,
      moneda: 'CLP'
    },
    factores: [`Base ${fromHistory ? 'mediana del historial simulado' : 'catálogo referencial'}: ${Math.round(base).toLocaleString('es-CL')} CLP.`, ...factors],
    base: fromHistory ? 'historial' : 'catalogo',
    aviso: 'Valores referenciales simulados para demostración; no son tarifas reales de León Servicios. Confirmar costos y alcance antes de cotizar.'
  };
}

function maintenanceFor(order) {
  const mileage = Number(order.kilometraje);
  const vehicle = {
    marca: String(order.vehiculo || '').split(/\s+/)[0] || '',
    modelo: String(order.vehiculo || '').split(/\s+/).slice(1).join(' '),
    anio: Number(order.anio)
  };
  const visits = visitsFor(vehicle);
  const suggestions = [];
  if (Number.isFinite(mileage)) {
    if (mileage >= 10000) suggestions.push('Aceite y filtro: revisar intervalo de 10.000 km.');
    if (mileage >= 20000) suggestions.push('Frenos: inspección referencial cada 20.000 km.');
    if (mileage >= 10000) suggestions.push('Neumáticos: revisar rotación referencial cada 10.000 km.');
    if (mileage >= 60000) suggestions.push('Distribución: verificar intervalo de 60.000–100.000 km según fabricante.');
  }
  suggestions.push('Líquido de frenos: confirmar fecha de cambio (referencia cada 2 años).');
  if (visits.length) suggestions.push(`Cliente frecuente: ${visits.length} visitas previas simuladas.`);
  return suggestions;
}

function buildSuggestions(orders) {
  const alertas = [];
  for (const order of orders) {
    const hours = Number(order.horasEnEstado);
    if (order.estado === 'En diagnóstico' && hours > THRESHOLDS.diagnosis) alertas.push(`${order.ref}: diagnóstico supera ${THRESHOLDS.diagnosis} h.`);
    if (order.estado === 'En reparación' && hours > THRESHOLDS.repair) alertas.push(`${order.ref}: reparación supera ${THRESHOLDS.repair} h.`);
    if (order.estado === 'Listo para retiro' && hours > THRESHOLDS.ready) alertas.push(`${order.ref}: listo hace más de ${THRESHOLDS.ready} h; recordar notificar al cliente.`);
    if (order.estado === 'Recepcionado' && normalize(order.bahia) === 'por asignar' && hours > THRESHOLDS.unassigned) alertas.push(`${order.ref}: recepción sin bahía por más de ${THRESHOLDS.unassigned} h.`);
  }
  const mantenciones = orders
    .filter(order => order.kilometraje !== null)
    .slice(0, 10)
    .map(order => ({
      ref: order.ref,
      vehiculo: order.vehiculo,
      sugerencias: maintenanceFor(order)
    }));
  return { alertas, mantenciones, ocupacion: occupancy(orders) };
}

const faqs = [
  {
    terms: ['crear orden', 'creo una orden', 'como creo una orden', 'crear una ot', 'nueva orden', 'recepcion'],
    response: 'En Nueva recepción, ingresa los datos requeridos, registra un kilometraje entero no negativo y selecciona el servicio. Al guardar se genera la OT y su código de seguimiento.'
  },
  {
    terms: ['estado', 'significa', 'significan'],
    response: 'Recepcionado: ingreso registrado; En diagnóstico: revisión técnica; En reparación: trabajo en curso; Pruebas de calidad: verificación final; Listo para retiro: vehículo preparado para entrega.'
  },
  {
    terms: ['consulta cliente', 'consultar avance', 'tracker', 'seguimiento'],
    response: 'El cliente consulta el Tracker ingresando patente y código de seguimiento. El servidor entrega solo información pública de la orden y no requiere una sesión administrativa.'
  },
  {
    terms: ['datos ve', 've el cliente', 'privacidad tracker'],
    response: 'El Tracker muestra estado, avance estimado, responsable, entrega estimada y bitácora/mensaje del equipo. No debe mostrar RUT, teléfono ni correo.'
  },
  {
    terms: ['api patente', 'api de patentes', 'falla patente', 'patentes falla', 'falla en la api', 'boostr'],
    response: 'Si la consulta externa de patentes falla, el servidor intenta responder con el catálogo local de demostración. La API puede requerir BOOSTR_API_KEY para consultas externas.'
  },
  {
    terms: ['protege la clave', 'clave api', 'secreto', 'variable de entorno'],
    response: 'Las claves se configuran solo como variables de entorno del servidor. No se envían al navegador ni se incluyen en respuestas.'
  }
];

function answer(question, orders) {
  const text = normalize(question);
  const scoredFaqs = faqs.map(item => ({ item, score: scoreKeywords(text, item.terms) }));
  const bestFaq = scoredFaqs.sort((a, b) => b.score - a.score)[0];
  const intents = [
    { name: 'stopped', score: scoreKeywords(text, ['detenid', 'atrasad', 'demorad']) },
    { name: 'bays', score: scoreKeywords(text, ['bahia', 'ocupad', 'libre']) },
    { name: 'ready', score: scoreKeywords(text, ['retiro', 'listo']) },
    { name: 'mechanic', score: scoreKeywords(text, ['mecanico', 'carga', 'responsable']) },
    { name: 'summary', score: scoreKeywords(text, ['resumen', 'hoy', 'dia']) },
    { name: 'maintenance', score: scoreKeywords(text, ['mantencion', 'mantenimiento', 'kilometraje', 'corolla', 'toyota']) }
  ];
  const bestIntent = intents.sort((a, b) => b.score - a.score)[0];
  if (bestFaq.score > 0 && bestFaq.score >= bestIntent.score) return bestFaq.item.response;
  if (!bestIntent || bestIntent.score === 0) {
    return 'Puedo ayudarte con órdenes detenidas, bahías libres, resumen del día, mantenciones y preguntas frecuentes. Prueba: “¿Qué órdenes están detenidas?”, “¿Cuántas bahías hay libres?” o “¿Cómo creo una orden?”.';
  }
  const counts = stateCounts(orders);
  const bays = occupancy(orders);
  if (bestIntent.name === 'stopped') {
    const suggestions = buildSuggestions(orders).alertas;
    return suggestions.length ? `Alertas operativas: ${suggestions.join(' ')}` : 'No hay órdenes que superen los umbrales de alerta configurados en este momento.';
  }
  if (bestIntent.name === 'bays') return `Hay ${bays.libres} bahías libres y ${bays.ocupadas} ocupadas, de un total de ${bays.total}.`;
  if (bestIntent.name === 'ready') return `Hay ${counts['Listo para retiro']} órdenes listas para retiro. Revisa si corresponde notificar a sus clientes.`;
  if (bestIntent.name === 'mechanic') {
    const load = {};
    for (const order of orders) {
      const mechanic = order.responsable || 'Sin asignar';
      load[mechanic] = (load[mechanic] || 0) + 1;
    }
    return `Carga actual por responsable: ${Object.entries(load).map(([name, count]) => `${name}: ${count}`).join('; ') || 'sin órdenes'}.`;
  }
  if (bestIntent.name === 'summary') {
    return `Resumen del panel: ${orders.length} órdenes visibles; ${counts['En diagnóstico']} en diagnóstico, ${counts['En reparación']} en reparación, ${counts['Pruebas de calidad']} en pruebas y ${counts['Listo para retiro']} listas para retiro.`;
  }
  if (bestIntent.name === 'maintenance') {
    const makeOrModelMentioned = /\b(toyota|corolla|kia|sportage|mazda|suzuki|vitara|nissan|versa)\b/.test(text);
    const matchedVehicle = orders.find(item => text.includes(normalize(`${item.vehiculo} ${item.anio}`)));
    const order = matchedVehicle || (!makeOrModelMentioned ? orders.find(item => item.kilometraje !== null) : null);
    if (!order) return 'No hay kilometraje disponible para sugerir una mantención. Registra el dato para obtener referencias.';
    const suggestions = maintenanceFor(order);
    return `${order.vehiculo}: ${suggestions.join(' ')} Intervalos referenciales; confirmar con el manual del fabricante.`;
  }
  return 'Puedo ayudarte con órdenes detenidas, bahías libres, resumen del día, mantenciones y preguntas frecuentes. Prueba: “¿Qué órdenes están detenidas?”, “¿Cuántas bahías hay libres?” o “¿Cómo creo una orden?”.';
}

function factsForModel(orders) {
  const counts = stateCounts(orders);
  const bays = occupancy(orders);
  const prices = Object.keys(catalogPrices).map(service => {
    const amounts = history
      .filter(visit => normalize(visit.servicio) === normalize(service))
      .map(visit => visit.montoCLP)
      .sort((a, b) => a - b);
    return {
      servicio: service,
      registrosSimulados: amounts.length,
      medianaCLP: amounts.length ? median(amounts) : null
    };
  });
  return {
    totalOrdenes: orders.length,
    estados: counts,
    ocupacion: bays,
    alertas: buildSuggestions(orders).alertas.length,
    historialVisitasSimulado: history.length,
    preciosHistorialSimulado: prices
  };
}

module.exports = {
  VALID_STATES,
  THRESHOLDS,
  normalize,
  stateCounts,
  occupancy,
  visitsFor,
  getServicePrice,
  buildSuggestions,
  answer,
  factsForModel
};
