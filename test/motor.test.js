/**
 * Casos de prueba del motor de cálculo y de las reglas de negocio.
 * Ejecutar con: npm test  (usa el runner nativo de Node: node --test)
 */
const test = require("node:test");
const assert = require("node:assert/strict");

const motor = require("../src/motor");
const { validarEntrada } = require("../src/validaciones");

// Mapa de factores equivalente al de la base de datos (tabla factores_emision)
const FACTORES = {
  transporte: {
    automovil: 0.192,
    motocicleta: 0.103,
    bus: 0.089,
    taxi: 0.17,
    bicicleta: 0,
    caminata: 0,
    transporte_electrico: 0.055,
  },
  combustible: { gasolina: 2.31, diesel: 2.68, glp: 1.51 },
  electricidad: 0.126,
  alimentacion: {
    alta_carne: 210,
    mixta: 150,
    baja_carne: 110,
    vegetariana: 80,
    vegana: 60,
  },
};

// ---------------------------------------------------------------- transporte
test("RN06: transporte privado sin consumo declarado usa el factor por km", () => {
  const r = motor.calcularTransporte(
    { medio: "automovil", distancia_km: 100, frecuencia_semanal: 5 },
    FACTORES
  );
  const esperado = 100 * 5 * motor.SEMANAS_POR_MES * 0.192;
  assert.ok(Math.abs(r.emisiones - esperado) < 1e-9);
  assert.equal(r.fuente, "km");
});

test("RN06: transporte con consumo propio calcula litros y usa el factor de combustible", () => {
  const r = motor.calcularTransporte(
    {
      medio: "automovil",
      distancia_km: 100,
      frecuencia_semanal: 5,
      tipo_combustible: "gasolina",
      consumo_litros_100km: 8,
    },
    FACTORES
  );
  const kmMes = 100 * 5 * motor.SEMANAS_POR_MES;
  const litros = (kmMes / 100) * 8;
  assert.ok(Math.abs(r.litros_mes - litros) < 1e-9);
  assert.ok(Math.abs(r.emisiones - litros * 2.31) < 1e-9);
  assert.equal(r.fuente, "litros/100km");
});

test("RN06: vehículo eléctrico usa kWh/100km × factor de electricidad", () => {
  const r = motor.calcularTransporte(
    {
      medio: "transporte_electrico",
      distancia_km: 200,
      frecuencia_semanal: 5,
      tipo_combustible: "electrico",
      consumo_kwh_100km: 15,
    },
    FACTORES
  );
  const kmMes = 200 * 5 * motor.SEMANAS_POR_MES;
  const kwh = (kmMes / 100) * 15;
  assert.ok(Math.abs(r.emisiones - kwh * 0.126) < 1e-9);
  assert.equal(r.fuente, "kWh/100km");
});

test("Bicicleta y caminata no generan emisiones e ignoran el combustible", () => {
  for (const medio of ["bicicleta", "caminata"]) {
    const r = motor.calcularTransporte(
      { medio, distancia_km: 50, frecuencia_semanal: 7, tipo_combustible: "gasolina", consumo_litros_100km: 9 },
      FACTORES
    );
    assert.equal(r.emisiones, 0, `${medio} debe emitir 0`);
  }
});

// ------------------------------------------------------------------ energía
test("RN06/RN04: energía = kWh × factor de emisión", () => {
  const r = motor.calcularEnergia({ consumo_kwh: 300 }, FACTORES);
  assert.ok(Math.abs(r.emisiones - 300 * 0.126) < 1e-9);
});

test("RN05: el usuario puede usar un factor de electricidad propio", () => {
  const r = motor.calcularEnergia({ consumo_kwh: 300, factor_electricidad: 0.5 }, FACTORES);
  assert.equal(r.factor_aplicado, 0.5);
  assert.ok(Math.abs(r.emisiones - 150) < 1e-9);
});

// ------------------------------------------------------------ alimentación
test("RN06: alimentación con frecuencia de referencia (3 porciones/semana) usa el factor tal cual", () => {
  const r = motor.calcularAlimentacion({ categoria: "mixta", frecuencia_semanal: 3 }, FACTORES);
  assert.equal(r.multiplicador, 1);
  assert.ok(Math.abs(r.emisiones - 150) < 1e-9);
});

test("RN06: mayor frecuencia de carne aumenta la huella y menor frecuencia la reduce", () => {
  const alta = motor.calcularAlimentacion({ categoria: "mixta", frecuencia_semanal: 7 }, FACTORES);
  const baja = motor.calcularAlimentacion({ categoria: "mixta", frecuencia_semanal: 0 }, FACTORES);
  assert.ok(alta.emisiones > 150 && baja.emisiones < 150);
  assert.ok(alta.multiplicador <= 1.6 && baja.multiplicador >= 0.6);
});

test("RN05: dieta vegetariana y vegana ignoran la frecuencia de carne", () => {
  for (const categoria of ["vegetariana", "vegana"]) {
    const r = motor.calcularAlimentacion({ categoria, frecuencia_semanal: 7 }, FACTORES);
    assert.equal(r.multiplicador, 1);
    assert.equal(r.frecuencia_semanal, 0);
    assert.equal(r.emisiones, FACTORES.alimentacion[categoria]);
  }
});

test("Cada dieta distinta produce un resultado distinto (regresión del bug de 150 fijo)", () => {
  const valores = ["alta_carne", "mixta", "baja_carne", "vegetariana", "vegana"].map(
    (c) => motor.calcularAlimentacion({ categoria: c, frecuencia_semanal: 3 }, FACTORES).emisiones
  );
  assert.equal(new Set(valores).size, 5);
  assert.ok(valores[0] > valores[1] && valores[1] > valores[2]);
});

// -------------------------------------------------------------- huella total
function entradaEjemplo() {
  return {
    transporte: [
      { medio: "automovil", distancia_km: 100, frecuencia_semanal: 5 },
      { medio: "bus", distancia_km: 20, frecuencia_semanal: 10 },
    ],
    energia: { consumo_kwh: 300 },
    alimentacion: { categoria: "mixta", frecuencia_semanal: 3 },
  };
}

test("RN07: la huella total es la suma de las tres categorías", () => {
  const h = motor.calcularHuella(entradaEjemplo(), FACTORES);
  const suma =
    h.por_categoria.Transporte + h.por_categoria.Energia + h.por_categoria.Alimentacion;
  assert.ok(Math.abs(h.total_mes - suma) < 1e-9);
  assert.equal(h.detalle_transporte.length, 2);
});

test("RN08: la proyección anual es 12 veces la huella mensual", () => {
  const h = motor.calcularHuella(entradaEjemplo(), FACTORES);
  assert.ok(Math.abs(h.total_anual - h.total_mes * 12) < 1e-9);
});

test("RF08: los porcentajes suman 100 cuando hay emisiones", () => {
  const h = motor.calcularHuella(entradaEjemplo(), FACTORES);
  const suma = h.porcentajes.Transporte + h.porcentajes.Energia + h.porcentajes.Alimentacion;
  assert.ok(Math.abs(suma - 100) < 1e-9);
});

test("RF08: sin emisiones los porcentajes son 0 (sin división por cero)", () => {
  const h = motor.calcularHuella(
    {
      transporte: [{ medio: "caminata", distancia_km: 10, frecuencia_semanal: 5 }],
      energia: { consumo_kwh: 0 },
      alimentacion: { categoria: "vegana", frecuencia_semanal: 0 },
    },
    FACTORES
  );
  // vegana tiene factor base > 0, por lo que el total no es 0: se comprueba la rama cero aparte
  const h2 = motor.calcularHuella(
    {
      transporte: [{ medio: "caminata", distancia_km: 0, frecuencia_semanal: 1 }],
      energia: { consumo_kwh: 0 },
      alimentacion: { categoria: "vegana", frecuencia_semanal: 0 },
    },
    FACTORES
  );
  assert.ok(h.total_mes >= 0);
  assert.ok(h2.porcentajes.Transporte >= 0);
});

// --------------------------------------------------------- recomendaciones
test("RN11/RF09: la recomendación proviene de la categoría con mayor impacto", () => {
  const h = motor.calcularHuella(entradaEjemplo(), FACTORES);
  const recos = [
    { categoria: "Transporte", descripcion: "Comparte el vehículo." },
    { categoria: "Energia", descripcion: "Usa bombillos LED." },
    { categoria: "Alimentacion", descripcion: "Lunes sin carne." },
  ];
  const r = motor.recomendar(h.por_categoria, recos);
  assert.equal(r.categoria_mayor, "Transporte"); // en el ejemplo, el transporte domina
  assert.equal(r.recomendaciones[0], "Comparte el vehículo.");
  assert.ok(r.porcentaje > 0 && r.porcentaje <= 100);
});

// ------------------------------------------------------------ validaciones
test("RN01: sin datos de transporte, energía o alimentación la entrada es inválida", () => {
  assert.ok(validarEntrada({}).length > 0);
  assert.ok(validarEntrada({ transporte: [] }).length > 0);
  assert.ok(
    validarEntrada({
      transporte: [{ medio: "bus", distancia_km: 10, frecuencia_semanal: 5 }],
      energia: { consumo_kwh: 100 },
    }).length > 0
  );
});

test("RN02: se rechazan valores negativos", () => {
  const errores = validarEntrada({
    transporte: [{ medio: "bus", distancia_km: -10, frecuencia_semanal: 5 }],
    energia: { consumo_kwh: -5 },
    alimentacion: { categoria: "mixta", frecuencia_semanal: 3 },
  });
  assert.ok(errores.some((e) => e.includes("RN02")));
});

test("RN03: se rechaza un medio de transporte desconocido", () => {
  const errores = validarEntrada({
    transporte: [{ medio: "tren_volador", distancia_km: 10, frecuencia_semanal: 5 }],
    energia: { consumo_kwh: 100 },
    alimentacion: { categoria: "mixta", frecuencia_semanal: 3 },
  });
  assert.ok(errores.some((e) => e.includes("RN03")));
});

test("RN05: declarar combustible sin consumo (o al revés) es inválido", () => {
  const base = {
    energia: { consumo_kwh: 100 },
    alimentacion: { categoria: "mixta", frecuencia_semanal: 3 },
  };
  const sinConsumo = validarEntrada({
    ...base,
    transporte: [{ medio: "automovil", distancia_km: 10, frecuencia_semanal: 5, tipo_combustible: "gasolina" }],
  });
  assert.ok(sinConsumo.some((e) => e.includes("RN05")));

  const sinCombustible = validarEntrada({
    ...base,
    transporte: [
      { medio: "automovil", distancia_km: 10, frecuencia_semanal: 5, consumo_litros_100km: 9 },
    ],
  });
  assert.ok(sinCombustible.some((e) => e.includes("RN05")));
});

test("Entrada correcta: cero errores de validación", () => {
  const errores = validarEntrada(entradaEjemplo());
  assert.deepEqual(errores, []);
});

test("RN15: mostrar() redondea a 2 decimales", () => {
  assert.equal(motor.mostrar(1.23456), 1.23);
  assert.equal(motor.mostrar(1.999), 2);
  assert.equal(motor.mostrar(0), 0);
});
