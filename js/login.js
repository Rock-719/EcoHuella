/**
 * EcoHuella - Pantalla de acceso (login.html)
 * ---------------------------------------------------------------
 * Inicio de sesión y creación de cuenta con contraseña.
 * Al autenticarse se guarda el token y se pasa a app.html.
 */

// compartido.js ya restauró la sesión (variable `sesion`)
// Quien ya tiene una cuenta abierta no necesita ver este formulario
if (sesion) window.location.replace("app.html");

function mostrarAlertaAuth(mensaje) {
  const alerta = document.getElementById("alertaAuth");
  if (!mensaje) {
    alerta.classList.add("d-none");
    return;
  }
  alerta.textContent = mensaje;
  alerta.classList.remove("d-none");
}

/** Activa una de las dos pestañas de la tarjeta de acceso. */
function activarVistaAcceso(vista) {
  document.querySelectorAll("#vistasAcceso .nav-link").forEach((b) => {
    b.classList.toggle("active", b.dataset.vista === vista);
  });
  const esLogin = vista === "login";
  document.getElementById("loginForm").classList.toggle("d-none", !esLogin);
  document.getElementById("registroForm").classList.toggle("d-none", esLogin);
  mostrarAlertaAuth(null);
}

document
  .querySelectorAll("#vistasAcceso [data-vista]")
  .forEach((boton) =>
    boton.addEventListener("click", () =>
      activarVistaAcceso(boton.dataset.vista),
    ),
  );

const parametros = new URLSearchParams(window.location.search);
// login.html?vista=registro abre directamente la creación de cuenta
activarVistaAcceso(
  parametros.get("vista") === "registro" ? "registro" : "login",
);
// login.html?expirada=1 avisa que la sesión anterior ya no sirve
if (parametros.get("expirada") === "1")
  mostrarAlertaAuth("Tu sesión expiró o no es válida. Inicia sesión nuevamente.");

// ------------------------------------------------------------------
// Inicio de sesión
// ------------------------------------------------------------------
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrarAlertaAuth(null);

  const r = await api("/api/auth/login", {
    method: "POST",
    body: {
      correo: document.getElementById("loginCorreo").value,
      password: document.getElementById("loginPassword").value,
    },
  });

  if (!r.ok)
    return mostrarAlertaAuth(
      mensajeError("No fue posible iniciar sesión.", r.datos)[0],
    );

  e.target.reset();
  guardarSesion({ token: r.datos.token, usuario: r.datos.usuario });
  window.location.href = "app.html";
});

// ------------------------------------------------------------------
// Creación de cuenta
// ------------------------------------------------------------------
document
  .getElementById("registroForm")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    mostrarAlertaAuth(null);

    const password = document.getElementById("registroPassword").value;
    const confirmacion = document.getElementById("registroPassword2").value;

    if (password !== confirmacion) {
      return mostrarAlertaAuth("Las contraseñas no coinciden.");
    }

    const r = await api("/api/auth/registro", {
      method: "POST",
      body: {
        nombre: document.getElementById("registroNombre").value,
        correo: document.getElementById("registroCorreo").value,
        password,
      },
    });

    if (!r.ok)
      return mostrarAlertaAuth(
        mensajeError("No fue posible crear la cuenta.", r.datos)[0],
      );

    e.target.reset();
    guardarSesion({ token: r.datos.token, usuario: r.datos.usuario });
    window.location.href = "app.html";
  });
