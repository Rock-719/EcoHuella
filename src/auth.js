/**
 * EcoAutenticación - hash de contraseñas y sesiones.
 *
 * - Contraseñas: scrypt del módulo nativo `crypto` (no requiere dependencias).
 *   Formato almacenado:  scrypt:<sal_en_hex>:<hash_en_hex>
 * - Sesiones: token aleatorio de 32 bytes guardado en la tabla `sesiones`
 *   con fecha de expiración (7 días).
 */

const crypto = require("crypto");

const LONGITUD_MINIMA_PASSWORD = 6;
const DIAS_SESION = 7;

/** Genera el hash de una contraseña con una sal aleatoria. */
function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const sal = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(String(password), sal, 64, (error, buffer) => {
      if (error) return reject(error);
      resolve(`scrypt:${sal}:${buffer.toString("hex")}`);
    });
  });
}

/** Verifica una contraseña contra el hash almacenado (comparación constante). */
function verificarPassword(password, almacenado) {
  return new Promise((resolve) => {
    if (!almacenado || !almacenado.startsWith("scrypt:")) return resolve(false);
    const [, sal, hash] = almacenado.split(":");
    if (!sal || !hash) return resolve(false);

    crypto.scrypt(String(password), sal, 64, (error, buffer) => {
      if (error) return resolve(false);
      const hashCalculado = Buffer.from(buffer);
      const hashGuardado = Buffer.from(hash, "hex");
      resolve(
        hashCalculado.length === hashGuardado.length &&
          crypto.timingSafeEqual(hashCalculado, hashGuardado)
      );
    });
  });
}

/** Token de sesión: 64 caracteres hexadecimales (256 bits de entropía). */
function generarToken() {
  return crypto.randomBytes(32).toString("hex");
}

function fechaExpiracion() {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + DIAS_SESION);
  return fecha;
}

module.exports = {
  hashPassword,
  verificarPassword,
  generarToken,
  fechaExpiracion,
  LONGITUD_MINIMA_PASSWORD,
  DIAS_SESION,
};
