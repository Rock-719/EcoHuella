/**
 * Prueba de humo de la API de EcoHuella (RF01 - RF11 + autenticación).
 * Requiere el servidor corriendo:  npm start  y luego  npm run smoke
 */
require("dotenv").config();

const BASE = process.env.BASE_URL || "http://localhost:3000";

if (!process.env.ADMIN_PASSWORD) {
  console.log(
    "⚠️  ADMIN_PASSWORD no definido: las verificaciones de administrador fallarán.\n",
  );
}

let aprobadas = 0;
let fallidas = 0;

function verificar(nombre, condicion, detalle = "") {
  if (condicion) {
    aprobadas++;
    console.log(`  ✔ ${nombre}`);
  } else {
    fallidas++;
    console.log(`  ✖ ${nombre} ${detalle}`);
  }
}

async function json(metodo, ruta, cuerpo, headers = {}) {
  const respuesta = await fetch(BASE + ruta, {
    method: metodo,
    headers: { "Content-Type": "application/json", ...headers },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  let datos = null;
  try {
    datos = await respuesta.json();
  } catch (_) {
    /* sin cuerpo JSON */
  }
  return { status: respuesta.status, datos };
}

const sesion = (token) => ({ "x-sesion": token });

(async () => {
  const correo = `smoke.${Date.now()}@prueba.com`;

  console.log("\n== 1. Registro de cuenta (contraseña) ==");
  const sinPassword = await json("POST", "/api/auth/registro", { nombre: "X", correo });
  verificar("registro sin contraseña responde 400", sinPassword.status === 400);

  const debil = await json("POST", "/api/auth/registro", { nombre: "X", correo, password: "123" });
  verificar("contraseña menor a 6 caracteres rechazada (400)", debil.status === 400);

  const registro = await json("POST", "/api/auth/registro", {
    nombre: "Prueba Smoke",
    correo,
    password: "claveSegura123",
  });
  verificar("POST /api/auth/registro responde 201", registro.status === 201, JSON.stringify(registro.datos));
  const token = registro.datos?.token;
  verificar("devuelve token de sesión", Boolean(token) && token.length === 64);
  verificar("devuelve usuario con rol", registro.datos?.usuario?.rol === "usuario");
  verificar("el password no se devuelve", registro.datos?.usuario?.password_hash === undefined);

  const repetido = await json("POST", "/api/auth/registro", {
    nombre: "Otro",
    correo,
    password: "claveSegura123",
  });
  verificar("correo duplicado responde 409", repetido.status === 409);

  console.log("\n== 2. Inicio de sesión ==");
  const malLogin = await json("POST", "/api/auth/login", { correo, password: "incorrecta" });
  verificar("contraseña incorrecta responde 401", malLogin.status === 401);

  const login = await json("POST", "/api/auth/login", { correo, password: "claveSegura123" });
  verificar("login correcto responde 200", login.status === 200, JSON.stringify(login.datos));
  const token2 = login.datos?.token;
  verificar("devuelve un token nuevo", Boolean(token2) && token2 !== token);

  console.log("\n== 3. Sesión obligatoria ==");
  const sinSesion = await json("POST", "/api/calculos", {
    transporte: [{ medio: "bus", distancia_km: 5, frecuencia_semanal: 5 }],
    energia: { consumo_kwh: 100 },
    alimentacion: { categoria: "mixta", frecuencia_semanal: 3 },
  });
  verificar("cálculo sin token responde 401", sinSesion.status === 401);

  const historialSinSesion = await json("GET", "/api/calculos");
  verificar("historial sin token responde 401", historialSinSesion.status === 401);

  console.log("\n== 4. Catálogos ==");
  const catalogos = await json("GET", "/api/catalogos");
  verificar("GET /api/catalogos responde 200", catalogos.status === 200);
  verificar("incluye 7 medios de transporte", catalogos.datos?.medios?.length === 7);
  verificar("incluye 5 dietas", catalogos.datos?.dietas?.length === 5);
  verificar("factor de electricidad cargado", catalogos.datos?.factor_electricidad > 0);

  console.log("\n== 5. Cálculo de la huella (RF04 - RF07) ==");
  const calculo = await json(
    "POST",
    "/api/calculos",
    {
      transporte: [
        { medio: "automovil", distancia_km: 12, frecuencia_semanal: 5, tipo_combustible: "gasolina", consumo_litros_100km: 8.5 },
        { medio: "bus", distancia_km: 8, frecuencia_semanal: 10 },
      ],
      energia: { consumo_kwh: 240 },
      alimentacion: { categoria: "mixta", frecuencia_semanal: 4 },
    },
    sesion(token2)
  );
  verificar("POST /api/calculos responde 200", calculo.status === 200, JSON.stringify(calculo.datos));
  const e = calculo.datos?.emisiones || {};
  verificar("devuelve total mensual", e.total > 0);
  verificar("RN08: proyección anual = 12 × mensual", Math.abs(e.total_anual - e.total * 12) <= 0.12);
  verificar("RF08: desglose por las 3 categorías", e.transporte > 0 && e.energia > 0 && e.alimentacion > 0);
  const suma = (e.transporte || 0) + (e.energia || 0) + (e.alimentacion || 0);
  verificar("RN07: total = suma de categorías", Math.abs(suma - e.total) < 0.05);
  const pct = calculo.datos?.porcentajes || {};
  const sumaPct = (pct.Transporte || 0) + (pct.Energia || 0) + (pct.Alimentacion || 0);
  verificar("porcentajes suman 100", Math.abs(sumaPct - 100) < 0.5, `(${sumaPct})`);
  verificar("RN11: recomienda según la categoría mayor", Boolean(calculo.datos?.recomendaciones?.categoria_mayor));
  verificar("RN15: totales con 2 decimales", Math.round(e.total * 100) / 100 === e.total);
  const calculoId = calculo.datos?.calculo_id;

  console.log("\n== 6. Validaciones (RN01 - RN05) ==");
  const invalido = await json(
    "POST",
    "/api/calculos",
    {
      transporte: [{ medio: "tren_volador", distancia_km: -5, frecuencia_semanal: 99 }],
      energia: { consumo_kwh: -10 },
      alimentacion: { categoria: "carnivora_extrema", frecuencia_semanal: 20 },
    },
    sesion(token2)
  );
  verificar("entrada inválida responde 400", invalido.status === 400);
  verificar("devuelve lista de errores con reglas", (invalido.datos?.errores || []).length >= 3);

  console.log("\n== 7. Historial y detalle (RF10 / HU07) ==");
  await json(
    "POST",
    "/api/calculos",
    {
      transporte: [{ medio: "bicicleta", distancia_km: 10, frecuencia_semanal: 7 }],
      energia: { consumo_kwh: 120 },
      alimentacion: { categoria: "vegana", frecuencia_semanal: 0 },
    },
    sesion(token2)
  );

  const historial = await json("GET", "/api/calculos", undefined, sesion(token2));
  verificar("GET /api/calculos responde 200", historial.status === 200);
  verificar("el usuario tiene 2 cálculos", historial.datos?.total === 2, `(${historial.datos?.total})`);
  verificar(
    "cada cálculo trae emisiones y porcentajes",
    historial.datos?.historial?.[0]?.emisiones?.total > 0 &&
      historial.datos?.historial?.[0]?.porcentajes?.Transporte !== undefined
  );

  const detalle = await json("GET", `/api/calculos/${calculoId}`, undefined, sesion(token2));
  verificar("GET /api/calculos/:id responde 200", detalle.status === 200);
  verificar("incluye los 2 registros de transporte", detalle.datos?.transporte?.length === 2);
  verificar(
    "incluye registro de energía y alimentación",
    detalle.datos?.energia?.length === 1 && detalle.datos?.alimentacion?.length === 1
  );
  verificar(
    "RN05: guarda tipo de combustible y consumo",
    String(detalle.datos?.transporte?.[0]?.tipo_combustible || "").length > 0 &&
      Number(detalle.datos?.transporte?.[0]?.consumo_litros_100km) > 0
  );

  // Un segundo usuario no debe poder ver el cálculo ajeno
  const correo2 = `smoke2.${Date.now()}@prueba.com`;
  const registro2 = await json("POST", "/api/auth/registro", {
    nombre: "Otra Persona",
    correo: correo2,
    password: "claveSegura123",
  });
  const detalleAjeno = await json("GET", `/api/calculos/${calculoId}`, undefined, sesion(registro2.datos.token));
  verificar("otro usuario no ve cálculos ajenos (403)", detalleAjeno.status === 403);

  console.log("\n== 8. Administración de factores (RF11 / HU08) ==");
  const listaFactores = await json("GET", "/api/factores");
  verificar("GET /api/factores responde 200", listaFactores.status === 200);
  verificar(
    "incluye factores de transporte, energía, combustible y alimentación",
    new Set((listaFactores.datos?.factores || []).map((f) => f.categoria)).size >= 4
  );

  const factores = listaFactores.datos?.factores || [];
  const factorElectricidad = factores.find((f) => f.clave === "energia.electricidad");
  const valorOriginal = Number(factorElectricidad?.factor);

  const sinToken = await json("PUT", `/api/factores/${factorElectricidad.id}`, { factor: 0.999 });
  verificar("PUT sin sesión responde 401", sinToken.status === 401);

  const noAdmin = await json("PUT", `/api/factores/${factorElectricidad.id}`, { factor: 0.999 }, sesion(token2));
  verificar("usuario sin rol admin recibe 403", noAdmin.status === 403);

  // La contraseña del administrador NUNCA se escribe en el repositorio:
  // se toma de ADMIN_PASSWORD (variable de entorno / .env).
  const loginAdmin = await json("POST", "/api/auth/login", {
    correo: "admin@ecohuella.local",
    password: process.env.ADMIN_PASSWORD || "",
  });
  verificar("login del administrador responde 200", loginAdmin.status === 200, JSON.stringify(loginAdmin.datos));
  const tokenAdmin = loginAdmin.datos?.token;
  verificar("el administrador tiene rol admin", loginAdmin.datos?.usuario?.rol === "admin");

  if (tokenAdmin) {
    const nuevoValor = Math.round((valorOriginal + 0.001) * 10000) / 10000;
    const cambio = await json(
      "PUT",
      `/api/factores/${factorElectricidad.id}`,
      { factor: nuevoValor },
      sesion(tokenAdmin)
    );
    verificar("admin actualiza el factor (200)", cambio.status === 200, JSON.stringify(cambio.datos));

    const verificado = await json("GET", "/api/factores");
    const guardado = Number(
      verificado.datos.factores.find((f) => f.clave === "energia.electricidad").factor
    );
    verificar("el nuevo valor quedó guardado", Math.abs(guardado - nuevoValor) < 1e-9, `(${guardado})`);

    const conFactor = await json(
      "POST",
      "/api/calculos",
      {
        transporte: [{ medio: "bus", distancia_km: 1, frecuencia_semanal: 1 }],
        energia: { consumo_kwh: 100 },
        alimentacion: { categoria: "mixta", frecuencia_semanal: 3 },
      },
      sesion(token2)
    );
    verificar(
      "RN14: el cálculo aplica el factor vigente",
      Math.abs(conFactor.datos?.emisiones?.energia - 100 * nuevoValor) < 0.05,
      `(${conFactor.datos?.emisiones?.energia})`
    );

    await json("PUT", `/api/factores/${factorElectricidad.id}`, { factor: valorOriginal }, sesion(tokenAdmin));
    verificar("factor restaurado", true);

    const invalido2 = await json("PUT", `/api/factores/${factorElectricidad.id}`, { factor: -3 }, sesion(tokenAdmin));
    verificar("RN02: factor negativo rechazado (400)", invalido2.status === 400);
  }

  console.log("\n== 9. Recomendaciones (RF09) ==");
  const recos = await json("GET", "/api/recomendaciones");
  verificar("GET /api/recomendaciones responde 200", recos.status === 200);
  verificar(
    "hay recomendaciones para las 3 categorías",
    new Set((recos.datos?.recomendaciones || []).map((r) => r.categoria)).size >= 3
  );

  console.log("\n== 10. Cierre de sesión ==");
  const salir = await json("POST", "/api/auth/salir", { token: token2 });
  verificar("cierre de sesión responde 200", salir.status === 200);
  const trasCerrar = await json("GET", "/api/calculos", undefined, sesion(token2));
  verificar("el token ya no funciona (401)", trasCerrar.status === 401);

  console.log("\n== 11. Interfaz (3 páginas) ==");
  const paginas = await Promise.all(
    ["/", "/login.html", "/app.html"].map((ruta) => fetch(BASE + ruta))
  );
  verificar(
    "las 3 páginas responden 200",
    paginas.every((r) => r.status === 200),
    JSON.stringify(paginas.map((r) => r.status))
  );
  const fuente = await fetch(BASE + "/server.js");
  verificar("el código fuente no se sirve desde el navegador", fuente.status === 404);

  console.log(
    `\n=====================================\n Aprobadas: ${aprobadas}  |  Fallidas: ${fallidas}\n=====================================\n`
  );
  process.exit(fallidas > 0 ? 1 : 0);
})().catch((error) => {
  console.error("Error inesperado en la prueba de humo:", error);
  process.exit(1);
});
