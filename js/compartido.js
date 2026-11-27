/**
 * EcoHuella - Funciones compartidas por las tres páginas
 * ---------------------------------------------------------------
 * index.html  : pantalla de inicio (introducción al proyecto)
 * login.html  : inicio de sesión y creación de cuenta
 * app.html    : calculadora (requiere sesión)
 *
 * Aquí viven la sesión (token), el acceso a la API y la barra superior.
 */

let sesion = null; // { token, usuario: { id, nombre, correo, rol } }
const CLAVE_SESION = "ecohuella.sesion";

/**
 * Escapa un texto para insertarlo de forma segura en un innerHTML.
 * Evita que valores de la base de datos (claves, etiquetas, textos)
 * inyecten marcas <script> u otras etiquetas en la interfaz.
 */
function esc(valor) {
  return String(valor ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[
        c
      ]),
  );
}

/** Lee la sesión guardada en el navegador (null si no hay o está incompleta). */
function leerSesion() {
  try {
    const guardado = localStorage.getItem(CLAVE_SESION);
    const datos = guardado ? JSON.parse(guardado) : null;
    if (datos && datos.token && datos.usuario) return datos;
  } catch (_) {
    /* datos corruptos: se descartan */
  }
  localStorage.removeItem(CLAVE_SESION);
  return null;
}

function guardarSesion(datos) {
  sesion = datos;
  localStorage.setItem(CLAVE_SESION, JSON.stringify(datos));
}

/** Revoca la sesión en el servidor y vuelve a la pantalla de inicio. */
function cerrarSesion() {
  if (sesion && sesion.token) {
    fetch("/api/auth/salir", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-sesion": sesion.token },
    }).catch(() => {});
  }
  localStorage.removeItem(CLAVE_SESION);
  sesion = null;
  window.location.href = "index.html";
}

/** Petición a la API con el token de sesión cuando existe. */
async function api(ruta, opciones = {}) {
  const encabezados = { "Content-Type": "application/json" };
  if (sesion && sesion.token) encabezados["x-sesion"] = sesion.token;

  const respuesta = await fetch(ruta, {
    method: opciones.method || "GET",
    headers: encabezados,
    body:
      opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
  });

  let datos = null;
  try {
    datos = await respuesta.json();
  } catch (_) {
    /* respuesta sin cuerpo JSON */
  }

  // La sesión dejó de ser válida: se purga y se regresa al acceso
  if (respuesta.status === 401 && sesion) {
    localStorage.removeItem(CLAVE_SESION);
    sesion = null;
    window.location.href = "login.html?expirada=1";
  }

  return { ok: respuesta.ok, status: respuesta.status, datos };
}

/** Formato numérico en español con 2 decimales (RN15). */
const kg = (v) =>
  (Number(v) || 0).toLocaleString("es-CO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function mensajeError(predeterminado, datos) {
  if (datos && datos.errores && datos.errores.length) return datos.errores;
  return [datos && datos.error ? datos.error : predeterminado];
}

/**
 * Ajusta la barra superior según haya sesión o no:
 * - #btnAcceso (index/login): "Iniciar sesión" o "Ir a la calculadora".
 * - #userInfoHeader (app): nombre, distintivo de administrador y cierre.
 */
function pintarBarra() {
  const haySesion = Boolean(sesion);

  const acceso = document.getElementById("btnAcceso");
  if (acceso) {
    acceso.textContent = haySesion ? "Ir a la calculadora" : "Iniciar sesión";
    acceso.setAttribute("href", haySesion ? "app.html" : "login.html");
  }

  const info = document.getElementById("userInfoHeader");
  if (info) {
    info.classList.toggle("d-none", !haySesion);
    info.classList.toggle("d-flex", haySesion);
    if (haySesion) {
      document.getElementById("userNameDisplay").textContent =
        sesion.usuario.nombre;
      document
        .getElementById("userRoleBadge")
        .classList.toggle("d-none", sesion.usuario.rol !== "admin");
    }
  }
}

// El botón "Cerrar sesión" solo existe en app.html
document
  .getElementById("btnSalir")
  ?.addEventListener("click", cerrarSesion);

// Al cargar cualquier página: se restaura la sesión y se ajusta la barra.
// (login.js y app.js hacen uso adicional de esta sesión restaurada)
sesion = leerSesion();
pintarBarra();
