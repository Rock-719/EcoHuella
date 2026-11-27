/**
 * EcoHuella - Datos semilla: factores de emisión y recomendaciones.
 * Los factores son configurables por el administrador (RF11 / RN10).
 *
 * Los campos legacy_* permiten reconocer las filas creadas por la primera
 * versión del proyecto para asignarles la clave sin duplicar registros.
 */

const SEED_FACTORES = [
  // --- Transporte: kg CO₂e por kilómetro recorrido ---
  { clave: "transporte.automovil", categoria: "Transporte", subcategoria: "Automóvil", factor: 0.192, unidad: "kgCO2e/km", descripcion: "Automóvil a gasolina sin consumo declarado (promedio)", legacy_subcategoria: "Automóvil" },
  { clave: "transporte.motocicleta", categoria: "Transporte", subcategoria: "Motocicleta", factor: 0.103, unidad: "kgCO2e/km", descripcion: "Motocicleta a gasolina (promedio)", legacy_subcategoria: "Motocicleta" },
  { clave: "transporte.bus", categoria: "Transporte", subcategoria: "Bus Público", factor: 0.089, unidad: "kgCO2e/km", descripcion: "Bus público de pasajeros", legacy_subcategoria: "Bus Público" },
  { clave: "transporte.taxi", categoria: "Transporte", subcategoria: "Taxi", factor: 0.17, unidad: "kgCO2e/km", descripcion: "Taxi (vehículo ligero)", legacy_subcategoria: "Taxi" },
  { clave: "transporte.bicicleta", categoria: "Transporte", subcategoria: "Bicicleta/Caminata", factor: 0, unidad: "kgCO2e/km", descripcion: "Movimiento activo: cero emisiones", legacy_subcategoria: "Bicicleta/Caminata" },
  { clave: "transporte.caminata", categoria: "Transporte", subcategoria: "Caminata", factor: 0, unidad: "kgCO2e/km", descripcion: "Movimiento activo: cero emisiones", legacy_subcategoria: "Caminata" },
  { clave: "transporte.transporte_electrico", categoria: "Transporte", subcategoria: "Transporte Eléctrico", factor: 0.055, unidad: "kgCO2e/km", descripcion: "Metro, tranvía o bus eléctrico", legacy_subcategoria: "Transporte Eléctrico" },

  // --- Energía: kg CO₂e por kilovatio-hora ---
  { clave: "energia.electricidad", categoria: "Energia", subcategoria: "Red Eléctrica Promedio", factor: 0.126, unidad: "kgCO2e/kWh", descripcion: "Factor de emisión de la electricidad consumida", legacy_subcategoria: "Red Eléctrica Promedio" },

  // --- Combustibles: kg CO₂e por litro (vehículos con consumo declarado) ---
  { clave: "combustible.gasolina", categoria: "Combustible", subcategoria: "Gasolina", factor: 2.31, unidad: "kgCO2e/L", descripcion: "Combustión de gasolina por litro", legacy_subcategoria: "Gasolina" },
  { clave: "combustible.diesel", categoria: "Combustible", subcategoria: "Diésel", factor: 2.68, unidad: "kgCO2e/L", descripcion: "Combustión de diésel por litro", legacy_subcategoria: "Diésel" },
  { clave: "combustible.glp", categoria: "Combustible", subcategoria: "GLP", factor: 1.51, unidad: "kgCO2e/L", descripcion: "Gas licuado de petróleo por litro", legacy_subcategoria: "GLP" },

  // --- Alimentación: kg CO₂e al mes (referencia: 3 porciones de carne/semana) ---
  { clave: "alimentacion.alta_carne", categoria: "Alimentacion", subcategoria: "Alta presencia de carne", factor: 210, unidad: "kgCO2e/mes", descripcion: "Dieta con presencia alta de carne", legacy_subcategoria: "Alta carne" },
  { clave: "alimentacion.mixta", categoria: "Alimentacion", subcategoria: "Alimentación mixta", factor: 150, unidad: "kgCO2e/mes", descripcion: "Dieta mixta", legacy_subcategoria: "Mixta" },
  { clave: "alimentacion.baja_carne", categoria: "Alimentacion", subcategoria: "Bajo consumo de carne", factor: 110, unidad: "kgCO2e/mes", descripcion: "Dieta baja en carne", legacy_subcategoria: "Baja carne" },
  { clave: "alimentacion.vegetariana", categoria: "Alimentacion", subcategoria: "Vegetariana", factor: 80, unidad: "kgCO2e/mes", descripcion: "Dieta vegetariana", legacy_subcategoria: "Vegetariana" },
  { clave: "alimentacion.vegana", categoria: "Alimentacion", subcategoria: "Vegana", factor: 60, unidad: "kgCO2e/mes", descripcion: "Dieta vegana", legacy_subcategoria: "Vegana" },
];

const SEED_RECOMENDACIONES = [
  { clave: "reco.transporte.1", categoria: "Transporte", descripcion: "Intenta compartir tu vehículo o utilizar el transporte público al menos 2 días a la semana." },
  { clave: "reco.transporte.2", categoria: "Transporte", descripcion: "Para distancias cortas (menos de 2 km), prioriza caminar o usar bicicleta." },
  { clave: "reco.energia.1", categoria: "Energia", descripcion: "Desconecta los electrodomésticos y cargadores que no estés utilizando para evitar el consumo fantasma." },
  { clave: "reco.energia.2", categoria: "Energia", descripcion: "Sustituye los bombillos incandescentes por iluminación LED de bajo consumo." },
  { clave: "reco.alimentacion.1", categoria: "Alimentacion", descripcion: 'Considera implementar el "Lunes Sin Carne" para reducir tu impacto ambiental semanal.' },
  { clave: "reco.alimentacion.2", categoria: "Alimentacion", descripcion: "Aumenta el consumo de productos locales y de temporada para reducir emisiones por transporte de alimentos." },
];

module.exports = { SEED_FACTORES, SEED_RECOMENDACIONES };
