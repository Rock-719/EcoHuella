/**
 * EcoHuella - Motor de cálculo de huella de carbono personal
 * ---------------------------------------------------------
 * Módulo puro (sin base de datos ni HTTP) para poder probarlo con casos de prueba.
 *
 * Reglas de negocio aplicadas aquí:
 *   RN06  Emisiones = Actividad × Factor de emisión
 *   RN07  Huella Total = Transporte + Energía + Alimentación
 *   RN08  Resultados en kg CO₂e/mes y proyección a kg CO₂e/año
 *   RN11  La categoría con mayor contribución porcentual guía las recomendaciones
 *   RN13  Los resultados son estimaciones, no mediciones directas
 *   RN15  Se calcula con precisión completa y se redondea solo al mostrar (2 decimales)
 */

// Promedio de semanas por mes: 365 días / 12 meses / 7 días = 4.3452... (se usa 4.345)
const SEMANAS_POR_MES = 4.345;

// Límites de frecuencia (semanas)
const FRECUENCIA_TRANSPORTE_MIN = 1;
const FRECUENCIA_TRANSPORTE_MAX = 21; // 3 trayectos diarios
const FRECUENCIA_CARNE_MIN = 0;
const FRECUENCIA_CARNE_MAX = 7;

// La frecuencia de referencia de la dieta es 3 porciones de carne roja por semana.
const FRECUENCIA_CARNE_REFERENCIA = 3;
const MULT_MIN = 0.6;
const MULT_MAX = 1.6;

// Medios que no emiten (factor 0) e ignoran combustible
const MEDIOS_NO_MOTORIZADOS = ["bicicleta", "caminata"];

// Dietas cuyo factor no se ajusta por frecuencia de carne
const DIETAS_SIN_CARNE = ["vegetariana", "vegana"];

const CATEGORIAS = ["Transporte", "Energia", "Alimentacion"];

/** Redondea a 2 decimales solo para presentación (RN15). */
function mostrar(valor) {
  return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
}

/**
 * Multiplicador de frecuencia para alimentación omnívora.
 * frecuencia 0 -> 0.60 | frecuencia 3 (referencia) -> 1.00 | frecuencia 7 -> 1.53
 */
function multiplicadorFrecuencia(frecuencia) {
  const f = Number(frecuencia);
  const mult = 0.6 + 0.4 * (f / FRECUENCIA_CARNE_REFERENCIA);
  return Math.min(MULT_MAX, Math.max(MULT_MIN, mult));
}

/**
 * RF04 - Emisiones de CO₂e del transporte.
 * @param {object} registro { medio, distancia_km, frecuencia_semanal, tipo_combustible?, consumo_litros_100km?, consumo_kwh_100km? }
 * @param {object} factores { transporte: {medio: kg/km}, combustible: {tipo: kg/L}, electricidad: kg/kWh }
 */
function calcularTransporte(registro, factores) {
  const medio = String(registro.medio || "").toLowerCase();
  const distancia = Number(registro.distancia_km) || 0;
  const frecuencia = Number(registro.frecuencia_semanal) || 0;
  const kmMes = distancia * frecuencia * SEMANAS_POR_MES;

  const detalle = {
    medio,
    km_mes: kmMes,
    litros_mes: 0,
    kwh_mes: 0,
    factor_aplicado: 0,
    fuente: "km",
    emisiones: 0,
  };

  // Sin motor: factor 0 y no se considera combustible
  if (MEDIOS_NO_MOTORIZADOS.includes(medio)) {
    detalle.fuente = "sin emisiones";
    return detalle;
  }

  const tipoCombustible = (registro.tipo_combustible || "").toLowerCase();
  const consumoL = Number(registro.consumo_litros_100km);
  const consumoKwh = Number(registro.consumo_kwh_100km);

  // 1) Vehículo eléctrico: emisiones = (km/100 × kWh/100km) × factor electricidad
  if (tipoCombustible === "electrico" && consumoKwh > 0) {
    const kwhMes = (kmMes / 100) * consumoKwh;
    const factor = Number(factores.electricidad) || 0;
    detalle.kwh_mes = kwhMes;
    detalle.factor_aplicado = factor;
    detalle.fuente = "kWh/100km";
    detalle.emisiones = kwhMes * factor;
    return detalle;
  }

  // 2) Vehículo de combustión: emisiones = (km/100 × litros/100km) × factor litro
  const factorLitro = factores.combustible && factores.combustible[tipoCombustible];
  if (factorLitro && consumoL > 0) {
    const litrosMes = (kmMes / 100) * consumoL;
    detalle.litros_mes = litrosMes;
    detalle.factor_aplicado = Number(factorLitro);
    detalle.fuente = "litros/100km";
    detalle.emisiones = litrosMes * Number(factorLitro);
    return detalle;
  }

  // 3) Por defecto (transporte público o vehículo sin consumo declarado): km × factor por km
  const factorKm = factores.transporte && factores.transporte[medio];
  detalle.factor_aplicado = Number(factorKm) || 0;
  detalle.fuente = "km";
  detalle.emisiones = kmMes * detalle.factor_aplicado;
  return detalle;
}

/**
 * RF05 - Emisiones de CO₂e del consumo energético.
 * @param {object} registro { consumo_kwh, factor_electricidad? }
 */
function calcularEnergia(registro, factores) {
  const consumo = Number(registro.consumo_kwh) || 0;
  const factor =
    registro.factor_electricidad !== undefined && registro.factor_electricidad !== null && registro.factor_electricidad !== ""
      ? Number(registro.factor_electricidad)
      : Number(factores.electricidad) || 0;

  return {
    consumo_kwh: consumo,
    factor_aplicado: factor,
    emisiones: consumo * factor,
  };
}

/**
 * RF06 - Emisiones de CO₂e de la alimentación.
 * emisiones = factor_dieta (kg CO₂e/mes) × multiplicador_de_frecuencia
 * @param {object} registro { categoria, frecuencia_semanal? (porciones de carne por semana) }
 */
function calcularAlimentacion(registro, factores) {
  const categoria = String(registro.categoria || "").toLowerCase();
  const factor = factores.alimentacion && factores.alimentacion[categoria];
  const factorBase = Number(factor) || 0;

  const sinCarne = DIETAS_SIN_CARNE.includes(categoria);
  const frecuencia = sinCarne ? FRECUENCIA_CARNE_REFERENCIA : Number(registro.frecuencia_semanal) || 0;
  const multiplicador = sinCarne ? 1 : multiplicadorFrecuencia(frecuencia);

  return {
    categoria,
    factor_aplicado: factorBase,
    frecuencia_semanal: sinCarne ? 0 : frecuencia,
    multiplicador,
    emisiones: factorBase * multiplicador,
  };
}

/**
 * RF07 - Huella total (RN07), desglose y porcentajes (RF08).
 * @param {object} entrada { transporte: [], energia: {}, alimentacion: {} }
 * @param {object} factores mapa de factores activos
 */
function calcularHuella(entrada, factores) {
  const registrosTransporte = (entrada.transporte || []).map((r) =>
    calcularTransporte(r, factores)
  );
  const energia = calcularEnergia(entrada.energia || {}, factores);
  const alimentacion = calcularAlimentacion(entrada.alimentacion || {}, factores);

  const totalTransporte = registrosTransporte.reduce((s, r) => s + r.emisiones, 0);
  const total = totalTransporte + energia.emisiones + alimentacion.emisiones;

  const porCategoria = {
    Transporte: totalTransporte,
    Energia: energia.emisiones,
    Alimentacion: alimentacion.emisiones,
  };

  const porcentajes = {};
  for (const cat of CATEGORIAS) {
    porcentajes[cat] = total > 0 ? (porCategoria[cat] / total) * 100 : 0;
  }

  return {
    detalle_transporte: registrosTransporte,
    detalle_energia: energia,
    detalle_alimentacion: alimentacion,
    por_categoria: porCategoria,
    porcentajes,
    total_mes: total,
    total_anual: total * 12, // RN08
  };
}

/**
 * RF09 / RN11 - Recomendaciones de la categoría con mayor contribución.
 * @param {object} porCategoria {Transporte, Energia, Alimentacion}
 * @param {array} recomendaciones filas de la tabla recomendaciones {categoria, descripcion}
 */
function recomendar(porCategoria, recomendaciones, maximo = 2) {
  const mayor = CATEGORIAS.reduce((a, b) =>
    (porCategoria[b] || 0) > (porCategoria[a] || 0) ? b : a
  );

  const delCatalogo = (recomendaciones || []).filter(
    (r) => String(r.categoria).toLowerCase() === mayor.toLowerCase()
  );

  return {
    categoria_mayor: mayor,
    porcentaje: porcentajesSeguro(porCategoria, mayor),
    recomendaciones: delCatalogo.slice(0, maximo).map((r) => r.descripcion),
  };
}

function porcentajesSeguro(porCategoria, categoria) {
  const total = CATEGORIAS.reduce((s, c) => s + (porCategoria[c] || 0), 0);
  return total > 0 ? mostrar(((porCategoria[categoria] || 0) / total) * 100) : 0;
}

module.exports = {
  SEMANAS_POR_MES,
  FRECUENCIA_TRANSPORTE_MIN,
  FRECUENCIA_TRANSPORTE_MAX,
  FRECUENCIA_CARNE_MIN,
  FRECUENCIA_CARNE_MAX,
  MEDIOS_NO_MOTORIZADOS,
  DIETAS_SIN_CARNE,
  CATEGORIAS,
  mostrar,
  multiplicadorFrecuencia,
  calcularTransporte,
  calcularEnergia,
  calcularAlimentacion,
  calcularHuella,
  recomendar,
};
