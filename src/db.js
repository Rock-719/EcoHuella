/**
 * EcoHuella - Capa de acceso a datos (MySQL) y migración automática del esquema.
 *
 * Al iniciar la aplicación se ejecuta ensureSchema(), que:
 *   1. Crea las tablas si no existen (instalación nueva).
 *   2. Agrega columnas que falten en una base de datos existente (sin borrar datos).
 *   3. Ajusta la precisión de las columnas de emisiones (RN15).
 *   4. Siembra los factores de emisión, recomendaciones y el usuario administrador.
 */

// Carga las variables del archivo `.env` (si existe) ANTES de leer la
// configuración de la base de datos. Sin `.env` se usan los valores por defecto.
require("dotenv").config();

const mysql = require("mysql2/promise");
const { SEED_FACTORES, SEED_RECOMENDACIONES } = require("./seeds");
const { hashPassword } = require("./auth");

// Contraseña inicial del administrador (cambiable por variable de entorno ADMIN_PASSWORD)
const PASSWORD_ADMIN = process.env.ADMIN_PASSWORD || "admin123";

// En producción no se admite la contraseña por defecto: hay que definir
// ADMIN_PASSWORD antes de arrancar (en desarrollo y demo se mantiene admin123).
if (
  process.env.NODE_ENV === "production" &&
  PASSWORD_ADMIN === "admin123"
) {
  console.error(
    "❌ NODE_ENV=production: define ADMIN_PASSWORD (no se admite la contraseña por defecto).",
  );
  process.exit(1);
}

const dbConfig = {
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "ecouser",
  password: process.env.DB_PASSWORD || "1234",
  database: process.env.DB_NAME || "ecohuella_db",
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // DECIMAL -> number en JavaScript
  dateStrings: false,
};

const pool = mysql.createPool(dbConfig);

/** Ejecuta una consulta sobre el pool. */
async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

// ---------------------------------------------------------------------------
// Utilidades de migración
// ---------------------------------------------------------------------------

async function columnaExiste(tabla, columna) {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    [dbConfig.database, tabla, columna]
  );
  return rows[0].c > 0;
}

async function asegurarColumna(tabla, columna, definicion) {
  if (!(await columnaExiste(tabla, columna))) {
    await pool.query(`ALTER TABLE \`${tabla}\` ADD COLUMN \`${columna}\` ${definicion}`);
    console.log(`  + columna ${tabla}.${columna}`);
  }
}

async function indiceExiste(tabla, indice) {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS c FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?",
    [dbConfig.database, tabla, indice]
  );
  return rows[0].c > 0;
}

async function asegurarIndice(tabla, indice, definicion) {
  if (!(await indiceExiste(tabla, indice))) {
    await pool.query(`ALTER TABLE \`${tabla}\` ADD ${definicion}`);
    console.log(`  + índice ${tabla}.${indice}`);
  }
}

/** RN15: garantiza precisión de 4 decimales internos en columnas de emisiones. */
async function asegurarPrecision(tabla, columna) {
  const [rows] = await pool.query(
    "SELECT NUMERIC_SCALE AS escala FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    [dbConfig.database, tabla, columna]
  );
  if (rows.length && (rows[0].escala === null ? 0 : rows[0].escala) < 4) {
    await pool.query(
      `ALTER TABLE \`${tabla}\` MODIFY \`${columna}\` DECIMAL(12,4) NOT NULL DEFAULT 0`
    );
    console.log(`  ~ precisión ${tabla}.${columna} -> DECIMAL(12,4)`);
  }
}

// ---------------------------------------------------------------------------
// Definición de tablas (idempotente)
// ---------------------------------------------------------------------------

const TABLAS = [
  `CREATE TABLE IF NOT EXISTS usuarios (
     id INT NOT NULL AUTO_INCREMENT,
     nombre VARCHAR(100) NOT NULL,
     correo VARCHAR(100) NOT NULL,
     password_hash VARCHAR(255) NOT NULL DEFAULT '',
     rol VARCHAR(20) NOT NULL DEFAULT 'usuario',
     creado_en TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
     PRIMARY KEY (id),
     UNIQUE KEY uq_usuarios_correo (correo)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sesiones (
     id INT NOT NULL AUTO_INCREMENT,
     usuario_id INT NOT NULL,
     token VARCHAR(64) NOT NULL,
     creado_en TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
     expira_en DATETIME NOT NULL,
     PRIMARY KEY (id),
     UNIQUE KEY uq_sesiones_token (token),
     KEY idx_sesiones_usuario (usuario_id),
     CONSTRAINT fk_sesiones_usuario FOREIGN KEY (usuario_id)
       REFERENCES usuarios (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS factores_emision (
     id INT NOT NULL AUTO_INCREMENT,
     clave VARCHAR(60) NOT NULL,
     categoria VARCHAR(50) NOT NULL,
     subcategoria VARCHAR(50) NOT NULL,
     factor DECIMAL(12,4) NOT NULL,
     unidad VARCHAR(30) NOT NULL,
     descripcion VARCHAR(255) NULL,
     activo TINYINT(1) NOT NULL DEFAULT 1,
     PRIMARY KEY (id),
     UNIQUE KEY uq_factores_clave (clave)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS calculos_huella (
     id INT NOT NULL AUTO_INCREMENT,
     usuario_id INT NOT NULL,
     emisiones_transporte DECIMAL(12,4) NOT NULL,
     emisiones_energia DECIMAL(12,4) NOT NULL,
     emisiones_alimentacion DECIMAL(12,4) NOT NULL,
     emisiones_totales DECIMAL(12,4) NOT NULL,
     fecha_calculo TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
     PRIMARY KEY (id),
     KEY idx_calculo_usuario (usuario_id),
     CONSTRAINT fk_calculo_usuario FOREIGN KEY (usuario_id)
       REFERENCES usuarios (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS registro_transporte (
     id INT NOT NULL AUTO_INCREMENT,
     calculo_id INT NOT NULL,
     medio_transporte VARCHAR(30) NOT NULL,
     distancia_km DECIMAL(10,2) NOT NULL,
     frecuencia_semanal INT NOT NULL,
     tipo_combustible VARCHAR(20) NULL,
     consumo_litros_100km DECIMAL(8,2) NULL,
     consumo_kwh_100km DECIMAL(8,2) NULL,
     km_mes DECIMAL(12,2) NOT NULL DEFAULT 0,
     factor_aplicado DECIMAL(12,4) NOT NULL DEFAULT 0,
     fuente_factor VARCHAR(30) NOT NULL DEFAULT 'km',
     emisiones_co2e DECIMAL(12,4) NOT NULL,
     PRIMARY KEY (id),
     KEY idx_transporte_calculo (calculo_id),
     CONSTRAINT fk_transporte_calculo FOREIGN KEY (calculo_id)
       REFERENCES calculos_huella (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS registro_energia (
     id INT NOT NULL AUTO_INCREMENT,
     calculo_id INT NOT NULL,
     consumo_kwh DECIMAL(10,2) NOT NULL,
     factor_electricidad DECIMAL(12,4) NOT NULL DEFAULT 0,
     emisiones_co2e DECIMAL(12,4) NOT NULL,
     PRIMARY KEY (id),
     KEY idx_energia_calculo (calculo_id),
     CONSTRAINT fk_energia_calculo FOREIGN KEY (calculo_id)
       REFERENCES calculos_huella (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS registro_alimentacion (
     id INT NOT NULL AUTO_INCREMENT,
     calculo_id INT NOT NULL,
     categoria_dieta VARCHAR(30) NOT NULL,
     frecuencia_semanal INT NOT NULL DEFAULT 3,
     factor_aplicado DECIMAL(12,4) NOT NULL DEFAULT 0,
     multiplicador DECIMAL(5,3) NOT NULL DEFAULT 1.000,
     emisiones_co2e DECIMAL(12,4) NOT NULL,
     PRIMARY KEY (id),
     KEY idx_alimentacion_calculo (calculo_id),
     CONSTRAINT fk_alimentacion_calculo FOREIGN KEY (calculo_id)
       REFERENCES calculos_huella (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS recomendaciones (
     id INT NOT NULL AUTO_INCREMENT,
     clave VARCHAR(60) NULL,
     categoria VARCHAR(50) NOT NULL,
     descripcion TEXT NOT NULL,
     PRIMARY KEY (id),
     KEY idx_recomendaciones_categoria (categoria)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

// ---------------------------------------------------------------------------
// Migración principal
// ---------------------------------------------------------------------------

async function ensureSchema() {
  console.log("🗄️  Verificando esquema de ecohuella_db...");

  for (const ddl of TABLAS) await pool.query(ddl);

  // --- Columnas que pueden faltar en una base existente --------------------
  await asegurarColumna("usuarios", "rol", "VARCHAR(20) NOT NULL DEFAULT 'usuario'");
  await asegurarColumna("usuarios", "password_hash", "VARCHAR(255) NOT NULL DEFAULT ''");

  await asegurarColumna("factores_emision", "clave", "VARCHAR(60) NULL");
  await asegurarColumna("factores_emision", "descripcion", "VARCHAR(255) NULL");
  await asegurarColumna("factores_emision", "activo", "TINYINT(1) NOT NULL DEFAULT 1");

  await asegurarColumna("registro_transporte", "tipo_combustible", "VARCHAR(20) NULL");
  await asegurarColumna("registro_transporte", "consumo_litros_100km", "DECIMAL(8,2) NULL");
  await asegurarColumna("registro_transporte", "consumo_kwh_100km", "DECIMAL(8,2) NULL");
  await asegurarColumna("registro_transporte", "km_mes", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await asegurarColumna("registro_transporte", "factor_aplicado", "DECIMAL(12,4) NOT NULL DEFAULT 0");
  await asegurarColumna("registro_transporte", "fuente_factor", "VARCHAR(30) NOT NULL DEFAULT 'km'");

  await asegurarColumna("registro_energia", "factor_electricidad", "DECIMAL(12,4) NOT NULL DEFAULT 0");

  await asegurarColumna("registro_alimentacion", "frecuencia_semanal", "INT NOT NULL DEFAULT 3");
  await asegurarColumna("registro_alimentacion", "factor_aplicado", "DECIMAL(12,4) NOT NULL DEFAULT 0");
  await asegurarColumna("registro_alimentacion", "multiplicador", "DECIMAL(5,3) NOT NULL DEFAULT 1.000");

  await asegurarColumna("recomendaciones", "clave", "VARCHAR(60) NULL");

  // --- Compatibilidad con la BD original (filas sin clave) -----------------
  for (const f of SEED_FACTORES) {
    await pool.query(
      "UPDATE factores_emision SET clave = ? WHERE categoria = ? AND subcategoria = ? AND (clave IS NULL OR clave = '')",
      [f.clave, f.legacy_categoria || f.categoria, f.legacy_subcategoria || f.subcategoria]
    );
  }

  // --- Índice único de factores (requerido por ON DUPLICATE KEY) -----------
  await asegurarIndice("factores_emision", "uq_factores_clave", "UNIQUE KEY uq_factores_clave (clave)");

  // --- Precisión de las columnas de emisiones (RN15) -----------------------
  for (const [tabla, columnas] of Object.entries({
    calculos_huella: ["emisiones_transporte", "emisiones_energia", "emisiones_alimentacion", "emisiones_totales"],
    registro_transporte: ["emisiones_co2e"],
    registro_energia: ["emisiones_co2e"],
    registro_alimentacion: ["emisiones_co2e"],
  })) {
    for (const col of columnas) await asegurarPrecision(tabla, col);
  }

  // --- Datos semilla -------------------------------------------------------
  for (const f of SEED_FACTORES) {
    await pool.query(
      `INSERT INTO factores_emision (clave, categoria, subcategoria, factor, unidad, descripcion, activo)
       VALUES (?, ?, ?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE factor = factor`,
      [f.clave, f.categoria, f.subcategoria, f.factor, f.unidad, f.descripcion]
    );
  }

  const [existentes] = await pool.query("SELECT id, clave, categoria, descripcion FROM recomendaciones");
  for (const r of SEED_RECOMENDACIONES) {
    const fila = existentes.find(
      (e) => e.categoria === r.categoria && String(e.descripcion).trim() === r.descripcion.trim()
    );
    if (fila) {
      if (fila.clave !== r.clave) {
        await pool.query("UPDATE recomendaciones SET clave = ? WHERE id = ?", [r.clave, fila.id]);
      }
    } else {
      await pool.query("INSERT INTO recomendaciones (clave, categoria, descripcion) VALUES (?, ?, ?)", [
        r.clave,
        r.categoria,
        r.descripcion,
      ]);
    }
  }

  await pool.query(
    "INSERT INTO usuarios (nombre, correo, rol) VALUES ('Administrador', 'admin@ecohuella.local', 'admin') ON DUPLICATE KEY UPDATE nombre = nombre"
  );

  // Si el administrador aún no tiene contraseña, se le asigna la inicial.
  const [admins] = await pool.query("SELECT id, password_hash FROM usuarios WHERE rol = 'admin'");
  for (const admin of admins) {
    if (!admin.password_hash) {
      await pool.query("UPDATE usuarios SET password_hash = ? WHERE id = ?", [
        await hashPassword(PASSWORD_ADMIN),
        admin.id,
      ]);
      // Sin la contraseña en el log: los registros no deben contener secretos.
      console.log("  + contraseña inicial del administrador aplicada");
    }
  }

  // Sesiones caducadas: se eliminan en cada arranque.
  await pool.query("DELETE FROM sesiones WHERE expira_en < NOW()");

  console.log("✅ Esquema verificado (tablas, columnas y datos semilla).");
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
