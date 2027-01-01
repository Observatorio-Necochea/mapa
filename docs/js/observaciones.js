/* Observaciones del Observatorio en la portada (decisión del Observatorio, 12/12/2026): lecturas propias, como el avance de
 * la lluvia en el radar, que no son alertas oficiales. Salen de datos/observaciones.json; cada una se muestra solo
 * hasta su hora de vencimiento. Van en un bloque aparte de las alertas del SMN y lo dicen.
 */
(function () {
  "use strict";

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function hora(iso) {
    const m = /T(\d{2}:\d{2})/.exec(iso || "");
    return m ? m[1] : "";
  }
  function radar() {
    const t = (window.ICONOS || {}).radar;
    return t ? '<svg class="obs-icono" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + t + "</svg>" : "";
  }

  function bloque(d, ahora) {
    const t = ahora == null ? Date.now() : ahora;
    const vigentes = (d.observaciones || []).filter(function (o) {
      return Date.parse(o.hora) <= t + 5 * 60 * 1000 && Date.parse(o.vence) > t;
    }).sort(function (a, b) { return Date.parse(b.hora) - Date.parse(a.hora); });
    if (!vigentes.length) return "";
    return '<h3 class="obs-titulo">' + radar() + "Observación del Observatorio</h3>" +
      vigentes.map(function (o) {
        return '<p class="obs-texto"><strong>' + esc(hora(o.hora)) + ".</strong> " + esc(o.texto) + "</p>" +
          '<p class="obs-nota">' + esc(o.fuente) + " Vigente hasta las " + esc(hora(o.vence)) + ".</p>";
      }).join("") +
      '<p class="obs-nota obs-aviso">No es una alerta oficial: es una lectura propia. Ante una alerta, vale lo que diga el SMN.</p>';
  }

  // Monta el bloque en "el" y lo revisa cada 5 minutos (para que desaparezca al vencer). "alCambiar", después de cada dibujo.
  function montar(el, alCambiar) {
    let ultimo = null;
    function dibujar() {
      const html = ultimo ? bloque(ultimo) : "";
      el.innerHTML = html;
      el.hidden = !html;
      if (alCambiar) alCambiar();
    }
    function refrescar() {
      return fetch("datos/observaciones.json").then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (d) { ultimo = d; dibujar(); }).catch(function () { if (ultimo) dibujar(); });
    }
    const primera = refrescar();
    setInterval(refrescar, 5 * 60 * 1000);
    return primera;
  }

  window.ObservacionesObservatorio = { montar: montar, bloque: bloque };
})();
