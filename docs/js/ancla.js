/* Enlaces directos a una sección (por ejemplo, seguridad-vial.html#mapa-sat). El navegador salta a la sección apenas abre
 * la página, pero los gráficos y la lista se dibujan después, cuando llegan los datos, y la empujan hacia abajo. Acá se
 * vuelve a ubicar la sección cuando el contenido ya está. Si la persona ya tocó la página o empezó a bajar, no se mueve
 * nada. La página avisa que terminó de dibujar con el evento "observatorio:contenido-listo". */
(() => {
  "use strict";
  const id = location.hash.slice(1);
  if (!id) return;
  // Al recargar o volver atrás, el navegador repone el lugar donde estaba la persona.
  const visita = performance.getEntriesByType("navigation")[0];
  if (visita && visita.type !== "navigate") return;

  let enManos = false;
  for (const gesto of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(gesto, () => { enManos = true; }, { once: true, passive: true, capture: true });
  }
  const ubicar = () => {
    const seccion = document.getElementById(id);
    if (seccion && !enManos) seccion.scrollIntoView({ behavior: "instant", block: "start" });
  };
  document.addEventListener("observatorio:contenido-listo", () => {
    ubicar();
    // La letra de los títulos llega después que la lista y le cambia el alto a cada fila: mientras la página se acomoda,
    // la sección se vuelve a ubicar con cada cambio de alto.
    if (!("ResizeObserver" in window)) return;
    const altos = new ResizeObserver(() => { if (enManos) altos.disconnect(); else ubicar(); });
    altos.observe(document.body);
    setTimeout(() => altos.disconnect(), 10000);
  }, { once: true });
})();
