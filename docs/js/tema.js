/* Modo claro u oscuro de todo el sitio (pedidos del Observatorio, 30 y 31/12/2026 y 01/01/2027). El modo por defecto es el
 * oscuro; el claro, solo si la persona lo eligió con el botón de la barra. Cada página ya trae data-tema="oscuro" en <html>
 * y este archivo va en el <head>, antes que los estilos: así no hay un destello blanco al cargar. Al cambiar avisa con el evento "observatorio:tema-cambio" (lo escuchan los mapas y la portada). */
(() => {
  "use strict";
  const CLAVE = "observatorio-tema", raiz = document.documentElement;
  const BARRA = { claro: "#0a3445", oscuro: "#04121a" };   // iguales a --barra en css/base.css
  const oscuro = () => raiz.dataset.tema === "oscuro";
  function aplicar(tema) {
    raiz.dataset.tema = tema === "claro" ? "claro" : "oscuro";
    const poner = (nombre, valor) => { const m = document.querySelector(`meta[name="${nombre}"]`); if (m) m.content = valor; };
    poner("theme-color", BARRA[raiz.dataset.tema]);
    poner("color-scheme", oscuro() ? "dark" : "light");
  }
  let guardado = null;
  try { guardado = localStorage.getItem(CLAVE); } catch (e) { /* sin almacenamiento: queda el oscuro */ }
  aplicar(guardado);

  function rotular() {
    document.querySelectorAll(".sitio-tema").forEach((b) => {
      const texto = oscuro() ? "Pasar a modo claro" : "Pasar a modo oscuro";
      b.setAttribute("aria-label", texto);
      b.title = texto;
    });
  }
  function cambiar(tema) {
    aplicar(tema);
    rotular();
    window.dispatchEvent(new Event("observatorio:tema-cambio"));
  }
  document.addEventListener("DOMContentLoaded", rotular);
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".sitio-tema")) return;
    const nuevo = oscuro() ? "claro" : "oscuro";
    try { localStorage.setItem(CLAVE, nuevo); } catch (error) { /* se aplica igual, sin recordarlo */ }
    cambiar(nuevo);
  });
  // En papel, siempre claro: el navegador no imprime los fondos y la letra clara no se leería.
  let enPantalla = null;
  window.addEventListener("beforeprint", () => { enPantalla = raiz.dataset.tema; raiz.dataset.tema = "claro"; });
  window.addEventListener("afterprint", () => { if (enPantalla) raiz.dataset.tema = enPantalla; });
  // Otra pestaña del sitio cambió el modo.
  window.addEventListener("storage", (e) => { if (e.key === CLAVE) cambiar(e.newValue); });
})();
