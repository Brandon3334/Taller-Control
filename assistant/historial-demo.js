const vehicles = [
  { marca: 'Toyota', modelo: 'Corolla', anio: 2021, base: 64280 },
  { marca: 'Kia', modelo: 'Sportage', anio: 2020, base: 81700 },
  { marca: 'Mazda', modelo: '3', anio: 2019, base: 93600 },
  { marca: 'Suzuki', modelo: 'Vitara', anio: 2022, base: 52400 },
  { marca: 'Nissan', modelo: 'Versa', anio: 2018, base: 108300 }
];
const services = [
  'Mantenimiento preventivo',
  'Revisión de frenos',
  'Falla mecánica',
  'Mantenimiento preventivo'
];

const visitas = vehicles.flatMap((vehiculo, vehicleIndex) =>
  Array.from({ length: 4 }, (_, visitIndex) => {
    const monthsAgo = 18 - visitIndex * 5 + (vehicleIndex % 2);
    const fecha = new Date();
    fecha.setMonth(fecha.getMonth() - monthsAgo);
    return {
      vehiculo: { marca: vehiculo.marca, modelo: vehiculo.modelo, anio: vehiculo.anio },
      fecha: fecha.toISOString().slice(0, 10),
      servicio: services[(visitIndex + vehicleIndex) % services.length],
      kilometraje: vehiculo.base - (3 - visitIndex) * 9500,
      montoCLP: 72000 + vehicleIndex * 8500 + visitIndex * 12000,
      simulado: true
    };
  })
);

module.exports = visitas;
