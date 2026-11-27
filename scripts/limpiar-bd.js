#!/usr/bin/env node
/**
 * EcoHuella - Limpieza de datos de demostracion de la base de datos.
 *
 * Elimina los DATOS almacenados en la base de datos conservando:
 *   - El usuario administrador (admin@ecohuella.local) y todo lo suyo
 *     (sesiones, calculos y registros de actividad).
 *   - Los catalogos sembrados: factores_emision y recomendaciones (datos de
 *     configuracion de una instalacion nueva; opcionalmente se vacian con
 *     --incluir-catalogo y ensureSchema() los vuelve a sembrar al reiniciar).
 *
 * IMPORTANTE: el script unicamente ejecuta sentencias DELETE. No crea, modifica
 * ni elimina tablas, columnas, indices ni relaciones: el esquema se comprueba
 * con information_schema antes y despues para demostrar que queda intacto.
 *
 * Uso:
 *   node scripts/limpiar-bd.js                  Simulacion (no borra nada)
 *   node scripts/limpiar-bd.js --confirmar      Ejecuta la limpieza
 *   node scripts/limpiar-bd.js --confirmar --incluir-catalogo
 *   npm run limpiar                             (equivale al primero)
 */

const { query, pool } = require("../src/db");

const ADMIN_CORREO = "admin@ecohuella.local";

const TABLAS = [
  "usuarios",
  "sesiones",
  "calculos_huella",
  "registro_transporte",
  "registro_energia",
  "registro_alimentacion",
  "factores_emision",
  "recomendaciones",
];

// DELETE en orden hijo -> padre. Las relaciones son ON DELETE CASCADE, pero se
// borra cada tabla explicitamente para poder informar de las filas eliminadas.
const PASOS = [
  [
    "registro_transporte",
    "DELETE r FROM registro_transporte r INNER JOIN calculos_huella c ON c.id = r.calculo_id INNER JOIN usuarios u ON u.id = c.usuario_id WHERE u.correo <> ?",
  ],
  [
    "registro_energia",
    "DELETE r FROM registro_energia r INNER JOIN calculos_huella c ON c.id = r.calculo_id INNER JOIN usuarios u ON u.id = c.usuario_id WHERE u.correo <> ?",
  ],
  [
    "registro_alimentacion",
    "DELETE r FROM registro_alimentacion r INNER JOIN calculos_huella c ON c.id = r.calculo_id INNER JOIN usuarios u ON u.id = c.usuario_id WHERE u.correo <> ?",
  ],
  [
    "calculos_huella",
    "DELETE c FROM calculos_huella c INNER JOIN usuarios u ON u.id = c.usuario_id WHERE u.correo <> ?",
  ],
  [
    "sesiones",
    "DELETE s FROM sesiones s INNER JOIN usuarios u ON u.id = s.usuario_id WHERE u.correo <> ?",
  ],
  ["usuarios", "DELETE FROM usuarios WHERE correo <> ?"],
];

/** Recuento de filas por tabla + tamano del esquema (tablas y columnas). */
async function estado() {
  const filas = {};
  for (const tabla of TABLAS) {
    const rows = await query(`SELECT COUNT(*) AS n FROM \`${tabla}\``);
    filas[tabla] = rows[0].n;
  }
  const esquema = await query(
    "SELECT (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()) AS tablas, " +
      "(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()) AS columnas"
  );
  return { filas, tablas: esquema[0].tablas, columnas: esquema[0].columnas };
}

/** Tabla alineada con los recuentos antes/despues y las filas eliminadas. */
function pintar(titulo, antes, borradas, despues) {
  const ancho = Math.max(...TABLAS.map((t) => t.length), 6);
  console.log(`\n${titulo}`);
  console.log(
    "  " + "tabla".padEnd(ancho) + "  antes  borradas  despues"
  );
  for (const tabla of TABLAS) {
    console.log(
      "  " +
        tabla.padEnd(ancho) +
        String(antes.filas[tabla]).padStart(6) +
        String(borradas[tabla] ?? 0).padStart(10) +
        String(despues.filas[tabla]).padStart(9)
    );
  }
}

async function main() {
  const args = process.argv.slice(2);
  const confirmar = args.includes("--confirmar");
  const incluirCatalogo = args.includes("--incluir-catalogo");
  const desconocidos = args.filter(
    (a) => !["--confirmar", "--incluir-catalogo"].includes(a)
  );
  if (desconocidos.length) {
    console.error(`Argumento desconocido: ${desconocidos.join(" ")}`);
    console.error(
      "Opciones validas: --confirmar, --incluir-catalogo (ver cabecera del script)."
    );
    process.exitCode = 1;
    return;
  }

  console.log("EcoHuella - Limpieza de datos de la base de datos");
  console.log("=".repeat(60));

  const antes = await estado();

  if (!confirmar) {
    pintar("Recuentos actuales (simulacion, nada se elimina)", antes, {}, antes);
    console.log(`
Plan de limpieza (solo sentencias DELETE; el esquema no se toca):
  - Se conserva el administrador (${ADMIN_CORREO}) y todo lo
    que le corresponde: sesiones, calculos y registros.
  - Se eliminan los usuarios de prueba y sus datos de actividad.
  - Catalogos (factores_emision, recomendaciones): ${
    incluirCatalogo ? "se VACIARIAN (--incluir-catalogo)." : "conservados."
  }
  - Esquema actual: ${antes.tablas} tablas, ${antes.columnas} columnas.

Para ejecutar:  node scripts/limpiar-bd.js --confirmar`);
    return;
  }

  const borradas = {};
  for (const [tabla, sql] of PASOS) {
    const res = await query(sql, [ADMIN_CORREO]);
    borradas[tabla] = res.affectedRows;
  }
  if (incluirCatalogo) {
    borradas.factores_emision = (await query("DELETE FROM factores_emision"))
      .affectedRows;
    borradas.recomendaciones = (await query("DELETE FROM recomendaciones"))
      .affectedRows;
  }

  const despues = await estado();
  pintar("Resultado de la limpieza", antes, borradas, despues);

  // Comprobaciones finales: administrador conservado y esquema intacto.
  const admin = await query(
    "SELECT COUNT(*) AS n FROM usuarios WHERE correo = ? AND rol = 'admin'",
    [ADMIN_CORREO]
  );
  const esquemaIntacto =
    antes.tablas === despues.tablas && antes.columnas === despues.columnas;
  const total = Object.values(borradas).reduce((a, b) => a + b, 0);

  console.log(`\nFilas eliminadas en total: ${total}`);
  console.log(
    `Administrador conservado: ${admin[0].n === 1 ? "si" : "NO (ERROR)"}`
  );
  console.log(
    `Esquema intacto: ${
      esquemaIntacto
        ? `si (${despues.tablas} tablas, ${despues.columnas} columnas)`
        : "NO (ERROR)"
    }`
  );
  if (admin[0].n !== 1 || !esquemaIntacto) process.exitCode = 1;
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error("\nERROR:", err.message);
    await pool.end().catch(() => {});
    process.exit(1);
  });
