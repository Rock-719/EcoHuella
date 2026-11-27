/**
 * EcoHuella - Tema claro/oscuro
 * ------------------------------
 * Se carga en el <head> de index.html, login.html y app.html ANTES del primer
 * pintado para evitar el destello del tema contrario. El tema se aplica con el
 * atributo data-bs-theme ("light"/"dark") en <html> —modo nativo de
 * Bootstrap 5.3— y las variables de styles.css hacen el resto.
 *
 * La elección del usuario se guarda en localStorage ("ecohuella.tema").
 * Si aún no ha elegido, se respeta la preferencia del sistema
 * (prefers-color-scheme). El botón #btnTema de la barra superior alterna
 * el tema y publica el evento "eco:tema" (js/app.js repinta los gráficos).
 */
(function () {
  const CLAVE_TEMA = "ecohuella.tema";
  let tema = leerTema();

  function leerTema() {
    try {
      const guardado = localStorage.getItem(CLAVE_TEMA);
      if (guardado === "oscuro" || guardado === "claro") return guardado;
    } catch (_) {
      /* sin almacenamiento (modo privado): se usa la preferencia del sistema */
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "oscuro"
      : "claro";
  }

  function aplicarTema() {
    document.documentElement.setAttribute(
      "data-bs-theme",
      tema === "oscuro" ? "dark" : "light",
    );

    // Botón de la barra superior (si la página lo tiene)
    const boton = document.getElementById("btnTema");
    if (boton) {
      boton.textContent = tema === "oscuro" ? "☀️" : "🌙";
      boton.title =
        tema === "oscuro" ? "Cambiar al modo claro" : "Cambiar al modo oscuro";
      boton.setAttribute("aria-label", boton.title);
    }

    // Chart.js: colores de leyenda, ejes y rejilla según el tema
    // (afecta a los gráficos que se creen a partir de ahora)
    if (window.Chart) {
      Chart.defaults.color = tema === "oscuro" ? "#cbd5e1" : "#475569";
      Chart.defaults.borderColor =
        tema === "oscuro" ? "rgba(203,213,225,0.18)" : "rgba(71,85,105,0.15)";
    }
  }

  function alternarTema() {
    tema = tema === "oscuro" ? "claro" : "oscuro";
    try {
      localStorage.setItem(CLAVE_TEMA, tema);
    } catch (_) {
      /* sin almacenamiento: el cambio sigue visible en esta sesión */
    }
    aplicarTema();
    document.dispatchEvent(new CustomEvent("eco:tema", { detail: { tema } }));
  }

  // Aplicación inmediata (el script va en <head>) y cableado del botón cuando
  // el DOM esté listo (al parsear la cabecera el botón aún no existe).
  aplicarTema();
  document.addEventListener("DOMContentLoaded", function () {
    aplicarTema();
    const boton = document.getElementById("btnTema");
    if (boton) boton.addEventListener("click", alternarTema);
  });

  window.ecoTema = { alternar: alternarTema, actual: function () { return tema; } };
})();
