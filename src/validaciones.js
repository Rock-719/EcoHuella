/**
 * EcoHuella - Validación de datos de entrada (Reglas de negocio RN01 - RN05, RN09)
 * Devuelve una lista de errores; lista vacía = entrada válida.
 */

const {
  FRECUENCIA_TRANSPORTE_MIN,
  FRECUENCIA_TRANSPORTE_MAX,
  FRECUENCIA_CARNE_MIN,
  FRECUENCIA_CARNE_MAX,
} = require("./motor");

const MEDIOS = [
  "automovil",
  "motocicleta",
  "bus",
  "taxi",
  "bicicleta",
  "caminata",
  "transporte_electrico",
];

const COMBUSTIBLES = ["gasolina", "diesel", "glp", "electrico"];

const DIETAS = ["alta_carne", "mixta", "baja_carne", "vegetariana", "vegana"];

const esNumeroValido = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0; // RN02

function validarTransporte(registro, indice, errores) {
  const etiqueta = `Transporte ${indice + 1}`;

  if (!registro || typeof registro !== "object") {
    errores.push(`RN01: falta la información de ${etiqueta.toLowerCase()}.`);
    return;
  }

  if (!MEDIOS.includes(String(registro.medio || "").toLowerCase())) {
    errores.push(
      `RN03: ${etiqueta} debe indicar un medio de transporte válido (${MEDIOS.join(", ")}).`
    );
  }

  if (registro.distancia_km === undefined || !esNumeroValido(Number(registro.distancia_km))) {
    errores.push(`RN02/RN03: ${etiqueta} requiere una distancia en km mayor o igual a cero.`);
  }

  const freq = Number(registro.frecuencia_semanal);
  if (
    !Number.isInteger(freq) ||
    freq < FRECUENCIA_TRANSPORTE_MIN ||
    freq > FRECUENCIA_TRANSPORTE_MAX
  ) {
    errores.push(
      `RN03: ${etiqueta} requiere una frecuencia semanal entre ${FRECUENCIA_TRANSPORTE_MIN} y ${FRECUENCIA_TRANSPORTE_MAX} usos.`
    );
  }

  const tipo = (registro.tipo_combustible || "").toLowerCase();
  const consumoL = registro.consumo_litros_100km;
  const consumoKwh = registro.consumo_kwh_100km;

  if (tipo && !COMBUSTIBLES.includes(tipo)) {
    errores.push(
      `RN05: ${etiqueta} tiene un tipo de combustible no reconocido (${COMBUSTIBLES.join(", ")}).`
    );
  }

  // "Cuando corresponda": si se declara consumo, debe declararse el combustible y viceversa
  if (tipo && tipo !== "electrico" && (consumoL === undefined || Number(consumoL) <= 0)) {
    errores.push(`RN05: ${etiqueta} declara combustible ${tipo}, por lo que debe indicar consumo en litros/100 km.`);
  }
  if (tipo === "electrico" && (consumoKwh === undefined || Number(consumoKwh) <= 0)) {
    errores.push(`RN05: ${etiqueta} declara vehículo eléctrico, por lo que debe indicar consumo en kWh/100 km.`);
  }
  if (!tipo && (Number(consumoL) > 0 || Number(consumoKwh) > 0)) {
    errores.push(`RN05: ${etiqueta} indica un consumo del vehículo sin especificar el tipo de combustible.`);
  }
  if (consumoL !== undefined && consumoL !== "" && !esNumeroValido(Number(consumoL))) {
    errores.push(`RN02: ${etiqueta} tiene un consumo de combustible inválido.`);
  }
  if (consumoKwh !== undefined && consumoKwh !== "" && !esNumeroValido(Number(consumoKwh))) {
    errores.push(`RN02: ${etiqueta} tiene un consumo eléctrico inválido.`);
  }
}

function validarEntrada(entrada) {
  const errores = [];

  if (!entrada || typeof entrada !== "object") {
    errores.push("RN01: no se recibieron datos del cálculo.");
    return errores;
  }

  // RN01 - Datos obligatorios de las tres áreas
  const transporte = entrada.transporte;
  if (!Array.isArray(transporte) || transporte.length === 0) {
    errores.push("RN01: debe registrar al menos un medio de transporte.");
  } else {
    transporte.forEach((r, i) => validarTransporte(r, i, errores));
  }

  if (!entrada.energia || typeof entrada.energia !== "object") {
    errores.push("RN01: debe registrar el consumo de energía.");
  } else if (
    entrada.energia.consumo_kwh === undefined ||
    !esNumeroValido(Number(entrada.energia.consumo_kwh))
  ) {
    errores.push("RN02/RN04: el consumo eléctrico debe ser un valor en kWh mayor o igual a cero.");
  } else if (
    entrada.energia.factor_electricidad !== undefined &&
    entrada.energia.factor_electricidad !== "" &&
    !esNumeroValido(Number(entrada.energia.factor_electricidad))
  ) {
    errores.push("RN05: el factor de emisión de electricidad debe ser un número mayor o igual a cero.");
  }

  if (!entrada.alimentacion || typeof entrada.alimentacion !== "object") {
    errores.push("RN01: debe registrar su tipo de alimentación.");
  } else {
    const dieta = String(entrada.alimentacion.categoria || "").toLowerCase();
    if (!DIETAS.includes(dieta)) {
      errores.push(`RN05: la categoría de alimentación no es válida (${DIETAS.join(", ")}).`);
    } else {
      const freq = entrada.alimentacion.frecuencia_semanal;
      const sinCarne = dieta === "vegetariana" || dieta === "vegana";
      if (!sinCarne && (freq === undefined || freq === "")) {
        errores.push("RN01: indique la frecuencia semanal de consumo de carne roja.");
      } else if (freq !== undefined && freq !== "") {
        const f = Number(freq);
        if (!Number.isInteger(f) || f < FRECUENCIA_CARNE_MIN || f > FRECUENCIA_CARNE_MAX) {
          errores.push(
            `RN02: la frecuencia de consumo de carne debe estar entre ${FRECUENCIA_CARNE_MIN} y ${FRECUENCIA_CARNE_MAX} porciones por semana.`
          );
        }
      }
    }
  }

  return errores;
}

module.exports = { validarEntrada, MEDIOS, COMBUSTIBLES, DIETAS };
