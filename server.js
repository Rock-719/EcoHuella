const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const { pool, query, ensureSchema, cargarFactores } = require("./src/db");
const motor = require("./src/motor");
const {
  validarEntrada,
  MEDIOS,
  COMBUSTIBLES,
  DIETAS,
} = require("./src/validaciones");
const {
  hashPassword,
  verificarPassword,
  generarToken,
  fechaExpiracion,
  LONGITUD_MINIMA_PASSWORD,
} = require("./src/auth");

const app = express();

// Orígenes con permiso de CORS: la interfaz se sirve desde este mismo servidor
// en localhost; cualquier otro origen no recibe cabeceras CORS.
const ORIGENES_PERMITIDOS = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);
app.use(
  cors({
    origin: (origen, callback) => {
      if (!origen) return callback(null, true); // mismas peticiones y curl
      callback(null, ORIGENES_PERMITIDOS.has(origen));
    },
  }),
);

// Cabeceras de seguridad (helmet): CSP de la interfaz (solo fuentes propias y
// el CDN de jsdelivr), anti-clickjacking (frame-ancestors 'none'), sin MIME
// sniffing y sin la cabecera X-Powered-By. Sin HSTS porque corre por HTTP local.
app.use(
  helmet({
    hsts: false,
    frameguard: { action: "deny" }, // coherente con frame-ancestors 'none'
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'", "https://cdn.jsdelivr.net"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
        imgSrc: ["'self'", "data:", "blob:"],
        fontSrc: ["'self'", "https://cdn.jsdelivr.net", "data:"],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        // sin forzar https: la aplicación corre por HTTP en localhost
        upgradeInsecureRequests: null,
      },
    },
  }),
);

app.use(express.json());

// La interfaz se sirve desde la raíz con LISTA BLANCA: solo los recursos de la
// interfaz; el código fuente, la configuración y las carpetas internas no son
// descargables. La ruta se decodifica y se normaliza antes de comparar para que
// variantes como /x/../server.js, //server.js, /Server.js o /%73erver.js no
// puedan eludir la comprobación.
const RUTAS_PUBLICAS = new Set([
  "/",
  "/index.html",
  "/login.html",
  "/app.html",
  "/styles.css",
]);
app.use((req, res, next) => {
  let ruta;
  try {
    ruta = decodeURIComponent(req.path);
  } catch {
    return res.status(404).send("No encontrado");
  }
  ruta = path.posix.normalize(ruta.replace(/\/{2,}/g, "/"));
  if (ruta.includes("..") || ruta.includes("\\")) {
    return res.status(404).send("No encontrado");
  }
  // La API se resuelve más adelante con sus propias rutas (y un 404 JSON).
  if (ruta === "/api" || ruta.startsWith("/api/")) return next();
  const publica =
    RUTAS_PUBLICAS.has(ruta) ||
    /^\/js\/[A-Za-z0-9_-]+\.js$/.test(ruta) ||
    /^\/img\/[A-Za-z0-9_-]+\.(svg|png|jpg|jpeg|webp|ico)$/.test(ruta);
  if (!publica) return res.status(404).send("No encontrado");
  next();
});

app.use(express.static(__dirname));

const PUERTO = process.env.PORT || 3000;

// Utilidad: redondea a 2 decimales para presentación (RN15)
const dosDecimales = motor.mostrar;

// ---------------------------------------------------------------------------
// Middleware de sesión (autenticación por token)
// ---------------------------------------------------------------------------
function tokenDeSolicitud(req) {
  const autorizacion = req.headers.authorization || "";
  if (autorizacion.startsWith("Bearer ")) return autorizacion.slice(7).trim();
  // Solo cabeceras o cuerpo: la query ya no se acepta para que el token nunca
  // aparezca en la barra de direcciones, en los logs ni en el historial.
  return req.headers["x-sesion"] || (req.body && req.body.token) || null;
}

/** Adjunta req.usuario si el token enviado corresponde a una sesión vigente. */
async function obtenerSesion(req, res, next) {
  req.usuario = null;
  const token = tokenDeSolicitud(req);
  if (token) {
    try {
      const filas = await query(
        `SELECT u.id, u.nombre, u.correo, u.rol
           FROM sesiones s
           JOIN usuarios u ON u.id = s.usuario_id
          WHERE s.token = $1 AND s.expira_en > now()`,
        [token],
      );
      if (filas.length > 0) {
        req.usuario = filas[0];
        req.token = token;
      }
    } catch (error) {
      console.error("Error al consultar la sesión:", error);
    }
  }
  next();
}

function requiereSesion(req, res, next) {
  if (!req.usuario) {
    return res
      .status(401)
      .json({
        error: "Sesión no válida o expirada. Inicia sesión nuevamente.",
      });
  }
  next();
}

function requiereAdministrador(req, res, next) {
  if (!req.usuario) {
    return res
      .status(401)
      .json({
        error: "Sesión no válida o expirada. Inicia sesión nuevamente.",
      });
  }
  if (req.usuario.rol !== "admin") {
    return res
      .status(403)
      .json({
        error:
          "Solo el administrador puede administrar los factores de emisión (RF11).",
      });
  }
  next();
}

app.use("/api", obtenerSesion);

// Límite de intentos de autenticación (HTTP 429). El login solo cuenta los
// intentos fallidos (skipSuccessfulRequests), así un olvido aislado no afecta
// al usuario legítimo y la fuerza bruta queda frenada; el registro cuenta
// todas las peticiones para impedir el spam de cuentas y el consumo de scrypt.
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error:
      "Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.",
  },
});
const limiteRegistro = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "Demasiadas peticiones. Espera unos minutos y vuelve a intentarlo.",
  },
});
app.use("/api/auth/login", limiteLogin);
app.use("/api/auth/registro", limiteRegistro);
app.use("/api/usuarios", limiteRegistro);

/** Crea una sesión y devuelve el token (expira en 7 días). */
async function iniciarSesion(usuarioId) {
  const token = generarToken();
  await query(
    "DELETE FROM sesiones WHERE usuario_id = $1 AND expira_en < now()",
    [usuarioId],
  );
  await query(
    "INSERT INTO sesiones (usuario_id, token, expira_en) VALUES ($1, $2, $3)",
    [usuarioId, token, fechaExpiracion()],
  );
  return token;
}

const publicarUsuario = (u) => ({
  id: u.id,
  nombre: u.nombre,
  correo: u.correo,
  rol: u.rol,
});

// ---------------------------------------------------------------------------
// RF - Catálogos del formulario
// ---------------------------------------------------------------------------
app.get("/api/catalogos", async (_req, res) => {
  try {
    const factores = await cargarFactores();
    res.json({
      medios: MEDIOS,
      combustibles: COMBUSTIBLES,
      dietas: DIETAS,
      frecuencia_carne: {
        min: motor.FRECUENCIA_CARNE_MIN,
        max: motor.FRECUENCIA_CARNE_MAX,
      },
      frecuencia_transporte: {
        min: motor.FRECUENCIA_TRANSPORTE_MIN,
        max: motor.FRECUENCIA_TRANSPORTE_MAX,
      },
      semanas_por_mes: motor.SEMANAS_POR_MES,
      factor_electricidad: factores.electricidad,
      factores,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "No fue posible cargar los catálogos." });
  }
});

// ---------------------------------------------------------------------------
// Autenticación: registro, inicio y cierre de sesión
// ---------------------------------------------------------------------------
async function registrarUsuario(req, res) {
  // El cuerpo puede faltar (petición sin JSON): se usa un valor por defecto
  // para responder 400 en lugar de lanzar un TypeError.
  const cuerpo = req.body || {};
  const { nombre, correo } = cuerpo;
  const password = cuerpo.password ?? cuerpo.contrasena;

  if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(correo).trim())) {
    return res
      .status(400)
      .json({
        error: "El correo electrónico es obligatorio y debe ser válido.",
      });
  }
  if (!password || String(password).length < LONGITUD_MINIMA_PASSWORD) {
    return res.status(400).json({
      error: `La contraseña es obligatoria y debe tener al menos ${LONGITUD_MINIMA_PASSWORD} caracteres.`,
    });
  }

  try {
    const correoNormalizado = String(correo).trim().toLowerCase();
    const existe = await query(
      "SELECT id FROM usuarios WHERE correo = $1",
      [correoNormalizado],
    );
    if (existe.length > 0) {
      return res.status(409).json({
        error:
          "Ya existe una cuenta con ese correo. Inicia sesión con tu contraseña.",
      });
    }

    const nombreFinal =
      nombre && String(nombre).trim()
        ? String(nombre).trim().slice(0, 100)
        : "Usuario Eco";

    const resultado = await query(
      "INSERT INTO usuarios (nombre, correo, password_hash) VALUES ($1, $2, $3) RETURNING id",
      [nombreFinal, correoNormalizado, await hashPassword(password)],
    );

    const usuario = {
      id: resultado[0].id,
      nombre: nombreFinal,
      correo: correoNormalizado,
      rol: "usuario",
    };
    const token = await iniciarSesion(usuario.id);
    res
      .status(201)
      .json({ mensaje: "Cuenta creada correctamente", usuario, token });
  } catch (error) {
    console.error("Error al registrar usuario:", error);
    res
      .status(500)
      .json({
        error: "Error interno en la base de datos al guardar el usuario.",
      });
  }
}

app.post("/api/auth/registro", registrarUsuario);
// Compatibilidad con la versión anterior del proyecto
app.post("/api/usuarios", registrarUsuario);

app.post("/api/auth/login", async (req, res) => {
  const { correo, password } = req.body || {};

  if (!correo || !password) {
    return res
      .status(400)
      .json({ error: "Debes indicar correo y contraseña." });
  }

  try {
    const correoNormalizado = String(correo).trim().toLowerCase();
    const filas = await query(
      "SELECT * FROM usuarios WHERE correo = $1",
      [correoNormalizado],
    );

    // Mismo mensaje para "no existe" y "contraseña incorrecta" (no se filtra si la cuenta existe)
    if (filas.length === 0) {
      return res
        .status(401)
        .json({ error: "Correo o contraseña incorrectos." });
    }

    const coincide = await verificarPassword(password, filas[0].password_hash);
    if (!coincide) {
      return res
        .status(401)
        .json({ error: "Correo o contraseña incorrectos." });
    }

    const usuario = publicarUsuario(filas[0]);
    const token = await iniciarSesion(usuario.id);
    res.json({ mensaje: "Sesión iniciada", usuario, token });
  } catch (error) {
    console.error("Error al iniciar sesión:", error);
    res.status(500).json({ error: "Error interno al iniciar sesión." });
  }
});

app.post("/api/auth/salir", async (req, res) => {
  const token = tokenDeSolicitud(req);
  if (token) await query("DELETE FROM sesiones WHERE token = $1", [token]);
  res.json({ mensaje: "Sesión cerrada correctamente." });
});

// ---------------------------------------------------------------------------
// RF04 - RF07 + RF09: calcular la huella, guardarla y recomendar (CU04)
// ---------------------------------------------------------------------------
app.post("/api/calculos", requiereSesion, async (req, res) => {
  const cuerpo = req.body || {};
  const usuarioId = req.usuario.id; // identidad provista por la sesión (token)

  // 1. Validación de entrada (RN01 - RN05)
  const errores = validarEntrada(cuerpo);
  if (errores.length > 0) {
    return res.status(400).json({ error: "Datos inválidos", errores });
  }

  // RN14: los cálculos nuevos usan los factores vigentes en la base de datos
  const factores = await cargarFactores();

  try {
    // 2. Motor de cálculo (RN06 - RN08, RN15)
    const huella = motor.calcularHuella(cuerpo, factores);

    // 3. Recomendaciones de la categoría con mayor impacto (RN11 / RF09)
    const recomendaciones = await query(
      "SELECT categoria, descripcion FROM recomendaciones",
    );
    const sugerencias = motor.recomendar(huella.por_categoria, recomendaciones);

    // 4. Persistencia en transacción (RN12)
    const conexion = await pool.connect();
    try {
      await conexion.query("BEGIN");

      const resultadoCalculo = await conexion.query(
        `INSERT INTO calculos_huella
           (usuario_id, emisiones_transporte, emisiones_energia, emisiones_alimentacion, emisiones_totales)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          usuarioId,
          huella.por_categoria.Transporte,
          huella.por_categoria.Energia,
          huella.por_categoria.Alimentacion,
          huella.total_mes,
        ],
      );
      const calculoId = resultadoCalculo.rows[0].id;

      for (let i = 0; i < huella.detalle_transporte.length; i++) {
        const t = huella.detalle_transporte[i];
        const entrada = cuerpo.transporte[i] || {};
        await conexion.query(
          `INSERT INTO registro_transporte
             (calculo_id, medio_transporte, distancia_km, frecuencia_semanal, tipo_combustible,
              consumo_litros_100km, consumo_kwh_100km, km_mes, factor_aplicado, fuente_factor, emisiones_co2e)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            calculoId,
            t.medio,
            Number(entrada.distancia_km) || 0,
            Number(entrada.frecuencia_semanal) || 0,
            entrada.tipo_combustible || null,
            entrada.consumo_litros_100km
              ? Number(entrada.consumo_litros_100km)
              : null,
            entrada.consumo_kwh_100km
              ? Number(entrada.consumo_kwh_100km)
              : null,
            t.km_mes,
            t.factor_aplicado,
            t.fuente,
            t.emisiones,
          ],
        );
      }

      await conexion.query(
        `INSERT INTO registro_energia (calculo_id, consumo_kwh, factor_electricidad, emisiones_co2e)
         VALUES ($1, $2, $3, $4)`,
        [
          calculoId,
          huella.detalle_energia.consumo_kwh,
          huella.detalle_energia.factor_aplicado,
          huella.detalle_energia.emisiones,
        ],
      );

      await conexion.query(
        `INSERT INTO registro_alimentacion
           (calculo_id, categoria_dieta, frecuencia_semanal, factor_aplicado, multiplicador, emisiones_co2e)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          calculoId,
          huella.detalle_alimentacion.categoria,
          huella.detalle_alimentacion.frecuencia_semanal,
          huella.detalle_alimentacion.factor_aplicado,
          huella.detalle_alimentacion.multiplicador,
          huella.detalle_alimentacion.emisiones,
        ],
      );

      await conexion.query("COMMIT");

      // 5. Respuesta (RN08 - kg CO₂e/mes y kg CO₂e/año, RF08 - desglose y %)
      res.json({
        success: true,
        calculo_id: calculoId,
        periodo: "mensual",
        emisiones: {
          transporte: dosDecimales(huella.por_categoria.Transporte),
          energia: dosDecimales(huella.por_categoria.Energia),
          alimentacion: dosDecimales(huella.por_categoria.Alimentacion),
          total: dosDecimales(huella.total_mes),
          total_anual: dosDecimales(huella.total_anual),
        },
        porcentajes: {
          Transporte: dosDecimales(huella.porcentajes.Transporte),
          Energia: dosDecimales(huella.porcentajes.Energia),
          Alimentacion: dosDecimales(huella.porcentajes.Alimentacion),
        },
        recomendaciones: sugerencias,
        nota: "Estimación en kg CO₂e (RN13): no corresponde a una medición directa.",
        // Claves alias para compatibilidad con versiones previas del front-end
        emisiones_transporte: dosDecimales(huella.por_categoria.Transporte),
        emisiones_energia: dosDecimales(huella.por_categoria.Energia),
        emisiones_alimentacion: dosDecimales(huella.por_categoria.Alimentacion),
        emisiones_totales: dosDecimales(huella.total_mes),
        recomendacion: sugerencias.recomendaciones[0] || null,
      });
    } catch (error) {
      await conexion.query("ROLLBACK");
      throw error;
    } finally {
      conexion.release();
    }
  } catch (error) {
    console.error("Error en el cálculo:", error);
    res
      .status(500)
      .json({ success: false, error: "Error interno al procesar el cálculo." });
  }
});

// ---------------------------------------------------------------------------
// RF10 - Historial de cálculos (CU07 / HU07)
// ---------------------------------------------------------------------------
app.get("/api/calculos", requiereSesion, async (req, res) => {
  const usuarioId = req.usuario.id; // cada usuario solo consulta su propio historial

  try {
    const filas = await query(
      `SELECT id, usuario_id, emisiones_transporte, emisiones_energia,
              emisiones_alimentacion, emisiones_totales, fecha_calculo
         FROM calculos_huella
        WHERE usuario_id = $1
        ORDER BY fecha_calculo DESC, id DESC`,
      [usuarioId],
    );

    const historial = filas.map((f) => {
      const total = Number(f.emisiones_totales) || 0;
      const pct = (v) =>
        total > 0 ? dosDecimales((Number(v) / total) * 100) : 0;
      return {
        id: f.id,
        fecha: f.fecha_calculo,
        emisiones: {
          transporte: dosDecimales(f.emisiones_transporte),
          energia: dosDecimales(f.emisiones_energia),
          alimentacion: dosDecimales(f.emisiones_alimentacion),
          total: dosDecimales(total),
          total_anual: dosDecimales(total * 12),
        },
        porcentajes: {
          Transporte: pct(f.emisiones_transporte),
          Energia: pct(f.emisiones_energia),
          Alimentacion: pct(f.emisiones_alimentacion),
        },
      };
    });

    res.json({ total: historial.length, historial });
  } catch (error) {
    console.error("Error al consultar historial:", error);
    res.status(500).json({ error: "No fue posible consultar el historial." });
  }
});

// ---------------------------------------------------------------------------
// RF10 - Detalle de un cálculo con sus registros (HU07)
// ---------------------------------------------------------------------------
app.get("/api/calculos/:id", requiereSesion, async (req, res) => {
  const id = req.params.id;
  try {
    const calculo = await query(
      "SELECT * FROM calculos_huella WHERE id = $1",
      [id],
    );
    if (calculo.length === 0)
      return res.status(404).json({ error: "Cálculo no encontrado." });

    // Un usuario solo puede ver sus propios cálculos (el administrador, cualquiera)
    if (
      calculo[0].usuario_id !== req.usuario.id &&
      req.usuario.rol !== "admin"
    ) {
      return res
        .status(403)
        .json({ error: "No tienes permiso para ver este cálculo." });
    }

    const transporte = await query(
      "SELECT * FROM registro_transporte WHERE calculo_id = $1",
      [id],
    );
    const energia = await query(
      "SELECT * FROM registro_energia WHERE calculo_id = $1",
      [id],
    );
    const alimentacion = await query(
      "SELECT * FROM registro_alimentacion WHERE calculo_id = $1",
      [id],
    );

    res.json({
      calculo: {
        ...calculo[0],
        emisiones_totales: dosDecimales(calculo[0].emisiones_totales),
      },
      transporte,
      energia,
      alimentacion,
    });
  } catch (error) {
    console.error("Error al consultar detalle:", error);
    res
      .status(500)
      .json({ error: "No fue posible consultar el detalle del cálculo." });
  }
});

// ---------------------------------------------------------------------------
// RF09 - Catálogo de recomendaciones
// ---------------------------------------------------------------------------
app.get("/api/recomendaciones", async (req, res) => {
  try {
    const categoria = req.query.categoria;
    const filas = categoria
      ? await query(
          "SELECT id, categoria, descripcion FROM recomendaciones WHERE categoria = $1",
          [categoria],
        )
      : await query(
          "SELECT id, categoria, descripcion FROM recomendaciones ORDER BY categoria, id",
        );
    res.json({ recomendaciones: filas });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ error: "No fue posible consultar las recomendaciones." });
  }
});

// ---------------------------------------------------------------------------
// RF11 - Administración de factores de emisión (CU08 / HU08)
// ---------------------------------------------------------------------------
app.get("/api/factores", async (_req, res) => {
  try {
    const filas = await query(
      "SELECT id, clave, categoria, subcategoria, factor, unidad, descripcion, activo FROM factores_emision ORDER BY categoria, subcategoria",
    );
    res.json({ factores: filas });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "No fue posible consultar los factores." });
  }
});

app.post("/api/factores", requiereAdministrador, async (req, res) => {
  const { clave, categoria, subcategoria, factor, unidad, descripcion } =
    req.body || {};

  if (!clave || !categoria || !subcategoria || !unidad) {
    return res
      .status(400)
      .json({
        error:
          "RN05: clave, categoría, subcategoria y unidad son obligatorias.",
      });
  }
  const valor = Number(factor);
  if (!Number.isFinite(valor) || valor < 0) {
    return res
      .status(400)
      .json({
        error:
          "RN02: el factor de emisión debe ser un número mayor o igual a cero.",
      });
  }

  try {
    const resultado = await query(
      `INSERT INTO factores_emision (clave, categoria, subcategoria, factor, unidad, descripcion, activo)
       VALUES ($1, $2, $3, $4, $5, $6, 1)
       RETURNING id`,
      [
        String(clave).toLowerCase().trim(),
        categoria,
        subcategoria,
        valor,
        unidad,
        descripcion || null,
      ],
    );
    res.json({
      success: true,
      id: resultado[0].id,
      mensaje: "Factor creado correctamente (RN10).",
    });
  } catch (error) {
    // 23505 = unique_violation (PostgreSQL); 23505 sobre la restricción uq_factores_clave
    if (error.code === "23505") {
      return res
        .status(409)
        .json({ error: "Ya existe un factor con esa clave." });
    }
    console.error(error);
    res.status(500).json({ error: "No fue posible crear el factor." });
  }
});

app.put("/api/factores/:id", requiereAdministrador, async (req, res) => {
  const id = req.params.id;
  const { factor, activo } = req.body || {};
  const valor = Number(factor);

  if (factor !== undefined && (!Number.isFinite(valor) || valor < 0)) {
    return res
      .status(400)
      .json({
        error:
          "RN02: el factor de emisión debe ser un número mayor o igual a cero.",
      });
  }

  try {
    const existentes = await query(
      "SELECT id FROM factores_emision WHERE id = $1",
      [id],
    );
    if (existentes.length === 0)
      return res.status(404).json({ error: "Factor no encontrado." });

    // Los marcadores se numeran en orden de inserción: $1, $2, ...
    const campos = [];
    const valores = [];
    let marcador = 0;
    if (factor !== undefined) {
      marcador += 1;
      campos.push(`factor = $${marcador}`);
      valores.push(valor);
    }
    if (activo !== undefined) {
      marcador += 1;
      campos.push(`activo = $${marcador}`);
      valores.push(activo ? 1 : 0);
    }
    if (campos.length === 0) {
      return res
        .status(400)
        .json({ error: "No se recibieron valores para actualizar." });
    }
    marcador += 1;
    valores.push(id);

    await query(
      `UPDATE factores_emision SET ${campos.join(", ")} WHERE id = $${marcador}`,
      valores,
    );

    // RN14: los cálculos futuros usan el factor actualizado; los históricos conservan el suyo.
    res.json({
      success: true,
      mensaje:
        "Factor actualizado. Se aplicará en los próximos cálculos (RN14).",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "No fue posible actualizar el factor." });
  }
});

// ---------------------------------------------------------------------------
// Manejo de rutas desconocidas (API)
// ---------------------------------------------------------------------------
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "Recurso no encontrado." }),
);

// ---------------------------------------------------------------------------
// Manejador de errores: respuesta JSON con el código correspondiente y sin
// trazas de pila ni rutas internas del proyecto en el cuerpo.
// ---------------------------------------------------------------------------
app.use((error, _req, res, _next) => {
  console.error(error);
  const codigo = error.status || error.statusCode || 500;
  if (codigo >= 500) {
    return res.status(500).json({ error: "Error interno del servidor." });
  }
  return res.status(codigo).json({ error: "La solicitud no es válida." });
});

// ---------------------------------------------------------------------------
// Arranque: migrar esquema y luego escuchar peticiones
// ---------------------------------------------------------------------------
ensureSchema()
  .then(() => {
    app.listen(PUERTO, () => {
      console.log(`🚀 EcoHuella corriendo en http://localhost:${PUERTO}`);
      console.log(
        `   Base de datos: ${process.env.DB_NAME || "postgres"} @ ${process.env.DB_HOST || "localhost"}`,
      );
    });
  })
  .catch((error) => {
    console.error(
      "❌ No fue posible preparar la base de datos:",
      error.message,
    );
    process.exit(1);
  });

module.exports = app;
