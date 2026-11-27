/**
 * EcoHuella - Capa de acceso a datos (PostgreSQL / Supabase).
 *
 * Al iniciar la aplicación se ejecuta ensureSchema(), que:
 *   1. Comprueba la conexión con el servidor.
 *   2. Si faltan las tablas, aplica database/schema.sql (fuente única de
 *      verdad: el mismo archivo que se pega en el SQL Editor de Supabase).
 *   3. Siembra los factores de emisión y las recomendaciones (idempotente).
 *   4. Crea el administrador si no existe y le asigna la contraseña inicial.
 *   5. Elimina las sesiones caducadas.
 *
 * NOTA: a diferencia de la versión MySQL, ya no hay migración incremental de
 * columnas (asegurarColumna / information_schema): el esquema se define
 * únicamente en database/schema.sql.
 */

// Carga las variables del archivo `.env` (si existe) ANTES de leer la
// configuración de la base de datos. Sin `.env` se usan los valores por defecto.
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { Pool, types } = require("pg");
const { SEED_FACTORES, SEED_RECOMENDACIONES } = require("./seeds");
const { hashPassword } = require("./auth");

// ---------------------------------------------------------------------------
// Conversión de tipos: PostgreSQL devuelve numeric/bigint como STRING y el
// motor de cálculo necesita números. Sin estos parsers las emisiones
// llegarían como "12.34" y las sumas producirían texto.
//   1700 = numeric (DECIMAL), 20 = int8 (BIGINT / COUNT(*))
// ---------------------------------------------------------------------------
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));

// Contraseña inicial del administrador (cambiable por variable de entorno ADMIN_PASSWORD)
const PASSWORD_ADMIN = process.env.ADMIN_PASSWORD || "admin123";

const HOST = process.env.DB_HOST || "localhost";

/**
 * Configuración TLS. Supabase exige SSL; en desarrollo local no lo hay.
 *   DB_SSL=disable  -> sin TLS
 *   DB_SSL=require  -> TLS sin verificar la cadena de certificados
 *   DB_SSL=verify   -> TLS con verificación completa (por defecto en host remoto)
 *   (sin definir)   -> local sin TLS, remoto con verificación
 */
function sslDe(host) {
  const modo = (process.env.DB_SSL || "").toLowerCase();
  if (modo === "disable" || modo === "false" || modo === "0") return false;
  if (modo === "require") return { rejectUnauthorized: false };
  if (modo === "verify") return { rejectUnauthorized: true };
  return /^(localhost|127\.0\.0\.1|::1)$/i.test(host)
    ? false
    : { rejectUnauthorized: true };
}

const dbConfig = {
  host: HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
  database: process.env.DB_NAME || "postgres",
  max: Number(process.env.DB_POOL_MAX || 10),
  ssl: sslDe(HOST),
};

const pool = new Pool(dbConfig);

// Los errores de conexión no deben tumbar el proceso con un stack ininteligible:
// se deja el mensaje listo para que ensureSchema() informe con claridad.
pool.on("error", (error) => {
  console.error("⚠️  Conexión PostgreSQL inactiva:", error.message);
});

/** Ejecuta una consulta sobre el pool y devuelve las filas (array). */
async function query(sql, params = []) {
  const resultado = await pool.query(sql, params);
  return resultado.rows;
}

// ---------------------------------------------------------------------------
// Catálogos semilla (idempotente)
// ---------------------------------------------------------------------------
async function siembrarCatalogos() {
  for (const f of SEED_FACTORES) {
    await query(
      `INSERT INTO factores_emision (clave, categoria, subcategoria, factor, unidad, descripcion, activo)
       VALUES ($1, $2, $3, $4, $5, $6, 1)
       ON CONFLICT (clave) DO NOTHING`,
      [f.clave, f.categoria, f.subcategoria, f.factor, f.unidad, f.descripcion]
    );
  }

  for (const r of SEED_RECOMENDACIONES) {
    await query(
      `INSERT INTO recomendaciones (clave, categoria, descripcion)
       VALUES ($1, $2, $3)
       ON CONFLICT (categoria, descripcion) DO NOTHING`,
      [r.clave, r.categoria, r.descripcion]
    );
  }
}

// En producción no se admite la contraseña por defecto: hay que definir
// ADMIN_PASSWORD antes de arrancar (solo aplica si hay que CREAR la
// contraseña, no si el administrador ya tiene hash en el esquema).
function exigirPasswordSegura() {
  if (process.env.NODE_ENV === "production" && PASSWORD_ADMIN === "admin123") {
    console.error(
      "❌ NODE_ENV=production: define ADMIN_PASSWORD (no se admite la contraseña por defecto).",
    );
    process.exit(1);
  }
}

async function asegurarAdministrador() {
  const filas = await query(
    "SELECT id, password_hash FROM usuarios WHERE rol = 'admin' ORDER BY id LIMIT 1"
  );

  if (filas.length === 0) {
    exigirPasswordSegura();
    await query(
      `INSERT INTO usuarios (nombre, correo, password_hash, rol)
       VALUES ('Administrador', 'admin@ecohuella.local', $1, 'admin')
       ON CONFLICT (correo) DO NOTHING`,
      [await hashPassword(PASSWORD_ADMIN)]
    );
    console.log("  + administrador creado");
    return;
  }

  // Si el administrador aún no tiene contraseña, se le asigna la inicial.
  if (!filas[0].password_hash) {
    exigirPasswordSegura();
    await query("UPDATE usuarios SET password_hash = $1 WHERE id = $2", [
      await hashPassword(PASSWORD_ADMIN),
      filas[0].id,
    ]);
    // Sin la contraseña en el log: los registros no deben contener secretos.
    console.log("  + contraseña inicial del administrador aplicada");
  }
}

// ---------------------------------------------------------------------------
// Migración principal
// ---------------------------------------------------------------------------
async function ensureSchema() {
  console.log(`🗄️  Verificando esquema de ${dbConfig.database} @ ${dbConfig.host}...`);

  // 1. Conexión
  await query("SELECT 1");

  // 2. ¿Existen las tablas? Si no, se aplica el script completo.
  const existente = await query("SELECT to_regclass('public.usuarios') AS tabla");
  if (!existente[0].tabla) {
    const archivo = path.join(__dirname, "..", "database", "schema.sql");
    console.log("  📦 Tablas no encontradas: aplicando database/schema.sql");
    await pool.query(fs.readFileSync(archivo, "utf8"));
    console.log("  + esquema creado (8 tablas + datos semilla)");
  }

  // 3. Catálogos (vuelve a poblarlos tras `npm run limpiar -- --incluir-catalogo`)
  await siembrarCatalogos();

  // 4. Administrador
  await asegurarAdministrador();

  // 5. Sesiones caducadas: se eliminan en cada arranque.
  await query("DELETE FROM sesiones WHERE expira_en < now()");

  console.log("✅ Esquema verificado (tablas, catálogos y administrador).");
}

/** Carga los factores activos en un mapa listo para el motor de cálculo. */
async function cargarFactores() {
  const filas = await query(
    "SELECT clave, categoria, subcategoria, factor, unidad FROM factores_emision WHERE activo = 1"
  );
  const mapa = { transporte: {}, combustible: {}, alimentacion: {}, electricidad: 0 };

  for (const f of filas) {
    const clave = String(f.clave || "").toLowerCase();
    const valor = Number(f.factor);
    if (clave.startsWith("transporte.")) mapa.transporte[clave.slice("transporte.".length)] = valor;
    else if (clave.startsWith("combustible.")) mapa.combustible[clave.slice("combustible.".length)] = valor;
    else if (clave.startsWith("alimentacion.")) mapa.alimentacion[clave.slice("alimentacion.".length)] = valor;
    else if (clave.startsWith("energia.")) mapa.electricidad = valor;
  }
  return mapa;
}

module.exports = { pool, query, dbConfig, ensureSchema, cargarFactores };
