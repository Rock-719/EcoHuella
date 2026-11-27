/**
 * EcoHuella - Lógica de la aplicación (app.html)
 * ---------------------------------------------------------------
 * RF01-RF03   Registro de transporte, energía y alimentación
 * RF04-RF07   Solicitud de cálculo al backend
 * RF08        Visualización: tabla, porcentajes y gráficos
 * RF09        Recomendaciones según la categoría de mayor impacto
 * RF10        Historial, detalle y comparación de cálculos
 * RF11        Administración de factores de emisión (rol admin)
 *
 * Requiere sesión: sin token válido se redirige a login.html.
 * Interfaz: Bootstrap 5 + paleta esmeralda (styles.css) + Chart.js
 */

let catalogos = null;
let historial = [];
let chartCategorias = null;
let chartHistorial = null;
// Último resultado calculado: permite repintar el doughnut al cambiar de tema
let ultimosResultados = null;

const MEDIOS_ETIQUETA = {
  automovil: "Automóvil",
  motocicleta: "Motocicleta",
  bus: "Bus público",
  taxi: "Taxi",
  bicicleta: "Bicicleta",
  caminata: "Caminata",
  transporte_electrico: "Transporte eléctrico",
};

const DIETAS_ETIQUETA = {
  alta_carne: "Alta presencia de carne",
  mixta: "Alimentación mixta",
  baja_carne: "Bajo consumo de carne",
  vegetariana: "Vegetariana",
  vegana: "Vegana",
};

const CATEGORIAS_ETIQUETA = {
  Transporte: "Transporte",
  Energia: "Energía",
  Alimentacion: "Alimentación",
};

// ------------------------------------------------------------------
// Utilidades de la aplicación
// ------------------------------------------------------------------
function mostrarErrores(lista) {
  const caja = document.getElementById("erroresBox");
  const cajaLista = document.getElementById("erroresLista");
  if (!lista || lista.length === 0) {
    caja.classList.add("d-none");
    cajaLista.innerHTML = "";
    return;
  }
  cajaLista.innerHTML = lista.map((e) => `<li>${e}</li>`).join("");
  caja.classList.remove("d-none");
  caja.scrollIntoView({ behavior: "smooth", block: "center" });
}

function mostrarAvisoApp(mensaje, tipo = "danger") {
  const aviso = document.getElementById("avisoApp");
  if (!mensaje) {
    aviso.classList.add("d-none");
    return;
  }
  aviso.className = `alert alert-${tipo} py-2 small`;
  aviso.textContent = mensaje;
}

// ------------------------------------------------------------------
// Navegación por pestañas
// ------------------------------------------------------------------
document.querySelectorAll("#menuPrincipal [data-tab]").forEach((boton) => {
  boton.addEventListener("click", () => {
    document
      .querySelectorAll("#menuPrincipal .nav-link")
      .forEach((b) => b.classList.remove("active"));
    boton.classList.add("active");

    document
      .querySelectorAll(".tab-panel")
      .forEach((p) => p.classList.add("d-none"));
    document
      .getElementById("tab-" + boton.dataset.tab)
      .classList.remove("d-none");

    if (boton.dataset.tab === "historial") cargarHistorial();
    if (boton.dataset.tab === "admin") cargarFactores();
  });
});

// ------------------------------------------------------------------
// Catálogos (RF01 - RF03)
// ------------------------------------------------------------------
async function cargarCatalogos() {
  const r = await api("/api/catalogos");
  if (!r.ok)
    return mostrarAvisoApp("No fue posible cargar los catálogos del formulario.");
  catalogos = r.datos;

  document.getElementById("tipoDieta").innerHTML = catalogos.dietas
    .map((d) => `<option value="${d}">${DIETAS_ETIQUETA[d] || d}</option>`)
    .join("");

  document.getElementById("frecuenciaCarne").innerHTML = Array.from(
    { length: catalogos.frecuencia_carne.max + 1 },
    (_, i) =>
      `<option value="${i}" ${i === 3 ? "selected" : ""}>${i} ${i === 1 ? "porción" : "porciones"}</option>`,
  ).join("");

  document.getElementById("factorElectricidad").value =
    catalogos.factor_electricidad;

  if (document.querySelectorAll("[data-fila]").length === 0)
    agregarFilaTransporte();
}

document.getElementById("factorCustom").addEventListener("change", (e) => {
  document
    .getElementById("factorElectricidad")
    .classList.toggle("d-none", !e.target.checked);
});

document.getElementById("tipoDieta").addEventListener("change", (e) => {
  const sinCarne = ["vegetariana", "vegana"].includes(e.target.value);
  document.getElementById("frecuenciaCarne").disabled = sinCarne;
  document.getElementById("notaDieta").classList.toggle("d-none", !sinCarne);
});

// ------------------------------------------------------------------
// RF01 - Filas de transporte
// ------------------------------------------------------------------
function agregarFilaTransporte(valores = {}) {
  const contenedor = document.getElementById("listaTransporte");
  const indice = contenedor.children.length + 1;
  const fila = document.createElement("div");
  fila.className = "fila-transporte";
  fila.dataset.fila = "1";

  fila.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-2">
      <span class="badge text-bg-light">MEDIO #${indice}</span>
      <button type="button" class="btn btn-link btn-sm text-danger text-decoration-none quitar-fila p-0">Quitar</button>
    </div>
    <div class="row g-2">
      <div class="col-12">
        <select class="form-select form-select-sm medio" aria-label="Medio de transporte"></select>
      </div>
      <div class="col-6">
        <input type="number" class="form-control form-control-sm distancia" min="0" step="0.1"
               placeholder="km por viaje" aria-label="Distancia en kilómetros por viaje"
               value="${valores.distancia_km ?? ""}" required />
      </div>
      <div class="col-6">
        <input type="number" class="form-control form-control-sm frecuencia" min="1" max="21" step="1"
               placeholder="usos por semana" aria-label="Usos por semana"
               value="${valores.frecuencia_semanal ?? ""}" required />
      </div>
      <div class="col-12">
        <select class="form-select form-select-sm combustible" aria-label="Tipo de combustible">
          <option value="">Sin combustible declarado (factor por km)</option>
          <option value="gasolina">Gasolina</option>
          <option value="diesel">Diésel</option>
          <option value="glp">GLP</option>
          <option value="electrico">Eléctrico</option>
        </select>
      </div>
      <div class="col-12 d-none consumo-contenedor">
        <input type="number" class="form-control form-control-sm consumo" min="0" step="0.1"
               aria-label="Consumo del vehículo" />
      </div>
    </div>`;

  const selectMedio = fila.querySelector(".medio");
  selectMedio.innerHTML = (
    catalogos ? catalogos.medios : Object.keys(MEDIOS_ETIQUETA)
  )
    .map((m) => `<option value="${m}">${MEDIOS_ETIQUETA[m] || m}</option>`)
    .join("");
  if (valores.medio) selectMedio.value = valores.medio;

  const selectCombustible = fila.querySelector(".combustible");
  if (valores.tipo_combustible)
    selectCombustible.value = valores.tipo_combustible;

  const contenedorConsumo = fila.querySelector(".consumo-contenedor");
  const inputConsumo = fila.querySelector(".consumo");

  const actualizarCombustible = () => {
    const medio = selectMedio.value;
    const noMotorizado = ["bicicleta", "caminata"].includes(medio);

    selectCombustible
      .closest(".col-12")
      .classList.toggle("d-none", noMotorizado);
    if (noMotorizado) selectCombustible.value = "";

    const tipo = selectCombustible.value;
    if (tipo === "gasolina" || tipo === "diesel" || tipo === "glp") {
      contenedorConsumo.classList.remove("d-none");
      inputConsumo.placeholder = "Consumo en litros / 100 km";
      inputConsumo.setAttribute("step", "0.1");
    } else if (tipo === "electrico") {
      contenedorConsumo.classList.remove("d-none");
      inputConsumo.placeholder = "Consumo en kWh / 100 km";
      inputConsumo.setAttribute("step", "0.1");
    } else {
      contenedorConsumo.classList.add("d-none");
      inputConsumo.value = "";
    }
  };

  selectMedio.addEventListener("change", actualizarCombustible);
  selectCombustible.addEventListener("change", actualizarCombustible);
  fila.querySelector(".quitar-fila").addEventListener("click", () => {
    if (document.querySelectorAll("[data-fila]").length > 1) fila.remove();
  });

  contenedor.appendChild(fila);
  actualizarCombustible();
}

document
  .getElementById("btnAgregarTransporte")
  .addEventListener("click", () => agregarFilaTransporte());

function recolectarTransporte() {
  return Array.from(document.querySelectorAll("[data-fila]")).map((fila) => {
    const registro = {
      medio: fila.querySelector(".medio").value,
      distancia_km: Number(fila.querySelector(".distancia").value),
      frecuencia_semanal: Number(fila.querySelector(".frecuencia").value),
    };
    const tipo = fila.querySelector(".combustible").value;
    const consumo = Number(fila.querySelector(".consumo").value);
    if (tipo) registro.tipo_combustible = tipo;
    if (tipo === "electrico") registro.consumo_kwh_100km = consumo;
    else if (tipo) registro.consumo_litros_100km = consumo;
    return registro;
  });
}

// ------------------------------------------------------------------
// RF04 - RF07: cálculo de la huella
// ------------------------------------------------------------------
document.getElementById("huellaForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrarErrores([]);

  const cuerpo = {
    transporte: recolectarTransporte(),
    energia: {
      consumo_kwh: Number(document.getElementById("consumokWh").value),
    },
    alimentacion: {
      categoria: document.getElementById("tipoDieta").value,
      frecuencia_semanal: Number(
        document.getElementById("frecuenciaCarne").value,
      ),
    },
  };

  if (document.getElementById("factorCustom").checked) {
    cuerpo.energia.factor_electricidad = Number(
      document.getElementById("factorElectricidad").value,
    );
  }

  const r = await api("/api/calculos", { method: "POST", body: cuerpo });
  if (!r.ok)
    return mostrarErrores(
      mensajeError("No fue posible calcular la huella.", r.datos),
    );

  ultimosResultados = r.datos;
  pintarResultados(r.datos);
  cargarHistorial();
});

function pintarResultados(datos) {
  const e = datos.emisiones;
  document.getElementById("totalEmisiones").textContent = kg(e.total);
  document.getElementById("totalAnual").textContent = kg(e.total_anual);

  document.getElementById("tablaResultados").innerHTML = [
    "Transporte",
    "Energia",
    "Alimentacion",
  ]
    .map(
      (c) => `
      <tr>
        <td>${CATEGORIAS_ETIQUETA[c]}</td>
        <td class="text-end fw-semibold">${kg(e[c.toLowerCase()])}</td>
        <td class="text-end">${kg(datos.porcentajes[c])} %</td>
      </tr>`,
    )
    .join("");

  const ctx = document.getElementById("chartCategorias").getContext("2d");
  if (chartCategorias) chartCategorias.destroy();
  chartCategorias = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: ["Transporte", "Energía", "Alimentación"],
      datasets: [
        {
          data: [e.transporte, e.energia, e.alimentacion],
          backgroundColor: ["#3b82f6", "#f59e0b", "#10b981"],
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false },
  });

  // RF09 - recomendaciones de la categoría con mayor contribución (RN11)
  const reco = datos.recomendaciones;
  const tarjeta = document.getElementById("cardRecomendacion");
  if (reco && reco.recomendaciones.length) {
    document.getElementById("recoCategoria").textContent =
      `Mayor impacto: ${CATEGORIAS_ETIQUETA[reco.categoria_mayor]} (${kg(reco.porcentaje)} % de tu huella)`;
    document.getElementById("textoRecomendacion").innerHTML =
      reco.recomendaciones.map((t) => `<li>${esc(t)}</li>`).join("");
    tarjeta.classList.remove("d-none");
  } else {
    tarjeta.classList.add("d-none");
  }
}

// ------------------------------------------------------------------
// RF10 - Historial, detalle y comparación
// ------------------------------------------------------------------
async function cargarHistorial() {
  const r = await api("/api/calculos");
  if (!r.ok) return;
  historial = r.datos.historial;

  const cuerpo = document.getElementById("tablaHistorial");
  if (historial.length === 0) {
    cuerpo.innerHTML = `<tr><td colspan="7" class="text-center text-secondary py-4">Sin cálculos registrados.</td></tr>`;
  } else {
    cuerpo.innerHTML = historial
      .map(
        (h) => `
      <tr>
        <td class="text-nowrap">${new Date(h.fecha).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}</td>
        <td class="text-end">${kg(h.emisiones.transporte)}</td>
        <td class="text-end">${kg(h.emisiones.energia)}</td>
        <td class="text-end">${kg(h.emisiones.alimentacion)}</td>
        <td class="text-end fw-semibold">${kg(h.emisiones.total)}</td>
        <td class="text-end text-secondary">${kg(h.porcentajes.Transporte)}/${kg(h.porcentajes.Energia)}/${kg(h.porcentajes.Alimentacion)}</td>
        <td class="text-center">
          <button class="btn btn-link btn-sm text-decoration-none ver-detalle p-0" data-id="${h.id}">Ver detalle</button>
        </td>
      </tr>`,
      )
      .join("");
  }

  const opciones = historial
    .map((h) => {
      const fecha = new Date(h.fecha).toLocaleDateString("es-CO", {
        dateStyle: "medium",
      });
      return `<option value="${h.id}">#${h.id} · ${fecha} · ${kg(h.emisiones.total)} kg</option>`;
    })
    .join("");
  document.getElementById("compararA").innerHTML = opciones;
  document.getElementById("compararB").innerHTML = opciones;
  if (historial.length > 1)
    document.getElementById("compararB").selectedIndex = 1;

  pintarGraficoHistorial();
}

function pintarGraficoHistorial() {
  const ctx = document.getElementById("chartHistorial").getContext("2d");
  const serie = [...historial].reverse();
  if (chartHistorial) chartHistorial.destroy();
  chartHistorial = new Chart(ctx, {
    type: "bar",
    data: {
      labels: serie.map((h) => `#${h.id}`),
      datasets: [
        {
          label: "Total",
          data: serie.map((h) => h.emisiones.total),
          backgroundColor: "#10b981",
        },
        {
          label: "Transporte",
          data: serie.map((h) => h.emisiones.transporte),
          backgroundColor: "#3b82f6",
        },
        {
          label: "Energía",
          data: serie.map((h) => h.emisiones.energia),
          backgroundColor: "#f59e0b",
        },
        {
          label: "Alimentación",
          data: serie.map((h) => h.emisiones.alimentacion),
          backgroundColor: "#64748b",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { beginAtZero: true } },
    },
  });
}

// Cambio de tema en caliente (evento "eco:tema" de js/tema.js): se repintan
// los gráficos con las funciones existentes para que tomen los colores nuevos
// de Chart.defaults. (No se mutan las opciones de Chart.js en caliente: su
// resolutor de scriptables entra en recursión _scriptable->_scriptable.)
document.addEventListener("eco:tema", function () {
  if (ultimosResultados) pintarResultados(ultimosResultados);
  if (chartHistorial) pintarGraficoHistorial();
});

document
  .getElementById("btnRecargarHistorial")
  .addEventListener("click", cargarHistorial);

document
  .getElementById("tablaHistorial")
  .addEventListener("click", async (e) => {
    const boton = e.target.closest(".ver-detalle");
    if (!boton) return;

    const r = await api(`/api/calculos/${boton.dataset.id}`);
    if (!r.ok)
      return alert(
        mensajeError("No fue posible cargar el detalle.", r.datos)[0],
      );

    const { calculo, transporte, energia, alimentacion } = r.datos;
    const filasTransporte = transporte
      .map(
        (t) => `
      <tr class="border-bottom">
        <td>${MEDIOS_ETIQUETA[t.medio_transporte] || t.medio_transporte}</td>
        <td class="text-end">${kg(t.distancia_km)} km × ${t.frecuencia_semanal}/sem</td>
        <td class="text-end">${kg(t.km_mes)} km/mes</td>
        <td class="text-end mono">${t.factor_aplicado} (${t.fuente_factor})</td>
        <td class="text-end fw-semibold">${kg(t.emisiones_co2e)}</td>
      </tr>`,
      )
      .join("");

    document.getElementById("contenidoDetalle").innerHTML = `
    <p class="mb-1">
      <span class="badge text-bg-light">Cálculo #${calculo.id}</span>
      ${new Date(calculo.fecha_calculo).toLocaleString("es-CO")} ·
      Total: <strong>${kg(calculo.emisiones_totales)} kg CO₂e/mes</strong>
    </p>
    <div class="table-responsive">
      <table class="table table-sm mb-0">
        <thead class="table-light">
          <tr>
            <th>Transporte</th>
            <th class="text-end">Uso</th>
            <th class="text-end">km/mes</th>
            <th class="text-end">Factor</th>
            <th class="text-end">kg CO₂e</th>
          </tr>
        </thead>
        <tbody>${filasTransporte}</tbody>
      </table>
    </div>
    <p class="mb-0">
      <strong>Energía:</strong> ${kg(energia[0]?.consumo_kwh)} kWh × ${energia[0]?.factor_electricidad}
      = ${kg(energia[0]?.emisiones_co2e)} kg CO₂e &nbsp;·&nbsp;
      <strong>Alimentación:</strong>
      ${DIETAS_ETIQUETA[alimentacion[0]?.categoria_dieta] || alimentacion[0]?.categoria_dieta}
      (frecuencia ${alimentacion[0]?.frecuencia_semanal ?? "-"}/sem, factor
      ${alimentacion[0]?.factor_aplicado} × ${alimentacion[0]?.multiplicador})
      = ${kg(alimentacion[0]?.emisiones_co2e)} kg CO₂e
    </p>`;

    document.getElementById("detalleCalculo").classList.remove("d-none");
    document
      .getElementById("detalleCalculo")
      .scrollIntoView({ behavior: "smooth", block: "start" });
  });

document
  .getElementById("btnCerrarDetalle")
  .addEventListener("click", () =>
    document.getElementById("detalleCalculo").classList.add("d-none"),
  );

document.getElementById("btnComparar").addEventListener("click", () => {
  const idA = Number(document.getElementById("compararA").value);
  const idB = Number(document.getElementById("compararB").value);
  const a = historial.find((h) => h.id === idA);
  const b = historial.find((h) => h.id === idB);
  const caja = document.getElementById("resultadoComparacion");

  if (!a || !b) return;
  caja.classList.remove("d-none");

  if (a.id === b.id) {
    caja.innerHTML = `<div class="alert alert-warning py-2 small mb-0">Selecciona dos cálculos distintos.</div>`;
    return;
  }

  const diferencia = b.emisiones.total - a.emisiones.total;
  const variacion =
    a.emisiones.total > 0 ? (diferencia / a.emisiones.total) * 100 : 0;
  const variacionTexto = Math.abs(variacion).toLocaleString("es-CO", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const esReduccion = diferencia <= 0;
  const color = esReduccion ? "text-success" : "text-danger";
  const flecha = esReduccion ? "▼ reducción" : "▲ aumento";

  caja.innerHTML = `
    <div class="row text-center g-2 mb-3">
      <div class="col-4">
        <div class="small text-secondary">Cálculo #${a.id}</div>
        <div class="fw-semibold">${kg(a.emisiones.total)} kg</div>
      </div>
      <div class="col-4">
        <div class="small text-secondary">Cálculo #${b.id}</div>
        <div class="fw-semibold">${kg(b.emisiones.total)} kg</div>
      </div>
      <div class="col-4">
        <div class="small text-secondary">Diferencia</div>
        <div class="fw-bold ${color}">${flecha}<br />${kg(Math.abs(diferencia))} kg (${variacionTexto} %)</div>
      </div>
    </div>
    <div class="table-responsive">
      <table class="table table-sm small mb-0">
        <thead class="table-light">
          <tr>
            <th>Categoría</th>
            <th class="text-end">#${a.id}</th>
            <th class="text-end">#${b.id}</th>
            <th class="text-end">Δ</th>
          </tr>
        </thead>
        <tbody>
          ${["transporte", "energia", "alimentacion"]
            .map((c) => {
              const d = b.emisiones[c] - a.emisiones[c];
              return `<tr>
                <td>${CATEGORIAS_ETIQUETA[c.charAt(0).toUpperCase() + c.slice(1)]}</td>
                <td class="text-end">${kg(a.emisiones[c])}</td>
                <td class="text-end">${kg(b.emisiones[c])}</td>
                <td class="text-end ${d <= 0 ? "text-success" : "text-danger"}">${d > 0 ? "+" : ""}${kg(d)}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>`;
});

// ------------------------------------------------------------------
// RF11 - Administración de factores de emisión
// ------------------------------------------------------------------
function mostrarAvisoAdmin(tipo, texto) {
  const aviso = document.getElementById("avisoAdmin");
  aviso.className = `alert alert-${tipo} py-2 small mb-3`;
  aviso.textContent = texto;
}

async function cargarFactores() {
  document.getElementById("avisoAdmin").classList.add("d-none");

  const r = await api("/api/factores");
  if (!r.ok) return;

  document.getElementById("tablaFactores").innerHTML = r.datos.factores
    .map(
      (f) => `
      <tr data-id="${f.id}">
        <td class="mono">${esc(f.clave)}</td>
        <td>${esc(CATEGORIAS_ETIQUETA[f.categoria] || f.categoria)}</td>
        <td>${esc(f.subcategoria)}</td>
        <td class="text-end">
          <input type="number" step="0.0001" min="0" value="${esc(f.factor)}"
                 class="valor-factor form-control form-control-sm text-end min-w-7rem" />
        </td>
        <td class="small text-secondary">${esc(f.unidad)}</td>
        <td class="text-center">
          <input type="checkbox" class="form-check-input activo-factor" ${f.activo ? "checked" : ""} />
        </td>
        <td class="text-center">
          <button class="guardar-factor btn btn-eco btn-sm">Guardar</button>
        </td>
      </tr>`,
    )
    .join("");
}

document
  .getElementById("tablaFactores")
  .addEventListener("click", async (e) => {
    const boton = e.target.closest(".guardar-factor");
    if (!boton) return;

    const fila = boton.closest("tr");
    const id = fila.dataset.id;
    const factor = Number(fila.querySelector(".valor-factor").value);
    const activo = fila.querySelector(".activo-factor").checked;

    const r = await api(`/api/factores/${id}`, {
      method: "PUT",
      body: { factor, activo },
    });

    if (r.ok) {
      mostrarAvisoAdmin(
        "success",
        "✔ Factor actualizado (RN14): se aplicará en los próximos cálculos.",
      );
    } else {
      mostrarAvisoAdmin(
        "danger",
        "✖ " +
          mensajeError("No fue posible actualizar el factor.", r.datos).join(
            " ",
          ),
      );
    }
  });

document
  .getElementById("formNuevoFactor")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(e.target).entries());
    datos.factor = Number(datos.factor);

    const r = await api("/api/factores", { method: "POST", body: datos });

    if (r.ok) {
      mostrarAvisoAdmin("success", "✔ Factor creado correctamente (RN10).");
      e.target.reset();
      cargarFactores();
    } else {
      mostrarAvisoAdmin(
        "danger",
        "✖ " + mensajeError("No fue posible crear el factor.", r.datos).join(" "),
      );
    }
  });

// ------------------------------------------------------------------
// Arranque: exigir sesión y cargar los datos iniciales
// ------------------------------------------------------------------
(async function iniciar() {
  // compartido.js ya restauró la sesión y pintó la barra superior
  if (!sesion) {
    window.location.replace("login.html");
    return;
  }

  document
    .getElementById("userRoleBadge")
    .classList.toggle("d-none", sesion.usuario.rol !== "admin");
  document
    .getElementById("tabAdmin")
    .classList.toggle("d-none", sesion.usuario.rol !== "admin");

  // Si el token ya no es válido, api() redirige a login.html?expirada=1
  await api("/api/calculos");

  cargarCatalogos();
  cargarHistorial();
})();
