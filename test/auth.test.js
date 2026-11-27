/**
 * Casos de prueba de la autenticación (hash de contraseñas y tokens de sesión).
 * Ejecutar con: npm test
 */
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  hashPassword,
  verificarPassword,
  generarToken,
  fechaExpiracion,
  LONGITUD_MINIMA_PASSWORD,
} = require("../src/auth");

test("hashPassword genera un hash con formato scrypt:sal:hash", async () => {
  const hash = await hashPassword("claveSegura123");
  const partes = hash.split(":");
  assert.equal(partes.length, 3);
  assert.equal(partes[0], "scrypt");
  assert.equal(partes[1].length, 32); // 16 bytes en hex
  assert.equal(partes[2].length, 128); // 64 bytes en hex
});

test("dos hashes de la misma contraseña son distintos (sal aleatoria)", async () => {
  const a = await hashPassword("claveSegura123");
  const b = await hashPassword("claveSegura123");
  assert.notEqual(a, b);
});

test("verificarPassword acepta la contraseña correcta y rechaza la incorrecta", async () => {
  const hash = await hashPassword("claveSegura123");
  assert.equal(await verificarPassword("claveSegura123", hash), true);
  assert.equal(await verificarPassword("claveErronea", hash), false);
  assert.equal(await verificarPassword("", hash), false);
});

test("verificarPassword rechaza valores corruptos o ausentes", async () => {
  assert.equal(await verificarPassword("cualquiera", ""), false);
  assert.equal(await verificarPassword("cualquiera", null), false);
  assert.equal(await verificarPassword("cualquiera", "md5:abc123"), false);
  assert.equal(await verificarPassword("cualquiera", "scrypt:soloSal"), false);
});

test("generarToken devuelve 64 caracteres hexadecimales (256 bits)", () => {
  const token = generarToken();
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.notEqual(token, generarToken());
});

test("la longitud mínima de contraseña es 6 caracteres", () => {
  assert.equal(LONGITUD_MINIMA_PASSWORD, 6);
});

test("la sesión expira 7 días después de crearse", () => {
  const expiracion = fechaExpiracion();
  const dias = (expiracion - new Date()) / (1000 * 60 * 60 * 24);
  assert.ok(dias > 6.9 && dias <= 7, `diferencia de ${dias} días`);
});
