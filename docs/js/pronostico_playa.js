// Pronóstico de playa del día (datos/pronostico_playa.json), cargado a mano desde el canal de WhatsApp
// "Reporte de playa" (pedido del Observatorio, 15/12/2026). Se muestra tal como llega y siempre con su fecha:
// si no es el de hoy, lo dice, para que nadie lo tome por el pronóstico del día.
(function () {
  "use strict";
  const el = document.getElementById("pronostico-playa");
  if (!el) return;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // Fecha de hoy en Necochea (AAAA-MM-DD), sin depender de la zona horaria del aparato.
  function hoy() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  function fechaCorta(f) {
    const p = f.split("-");
    return p[2] + "-" + p[1] + "-" + p[0];
  }

  fetch("datos/pronostico_playa.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (p) {
      if (!p.fecha || !p.texto) { el.hidden = true; return; }
      const deHoy = p.fecha === hoy();
      const adelanto = p.fecha > hoy(); // el guardavidas a veces lo manda la noche anterior
      const marea = (p.marea || []).map(function (m) {
        return "<li>" + (m.tipo === "pleamar" ? "🔺🌊 " : "🔻🌊 ") + esc(m.texto) + "</li>";
      }).join("");
      el.classList.toggle("viejo", !deHoy && !adelanto);
      el.innerHTML =
        '<button class="plegar" type="button" aria-expanded="true" aria-label="Achicar el pronóstico">−</button>' +
        '<p class="pp-titulo"><strong>Pronóstico de playa</strong> <span class="pp-fecha">' +
        (deHoy ? "de hoy, " + fechaCorta(p.fecha) : adelanto ? "adelanto para el " + fechaCorta(p.fecha) : "del " + fechaCorta(p.fecha) + ": no es el de hoy") + "</span></p>" +
        '<div class="pp-cuerpo">' +
        '<p class="pp-texto">' + esc(p.texto) + "</p>" +
        (p.actualizacion ? '<p class="pp-texto"><strong>Actualización ⚠:</strong> ' + esc(p.actualizacion) + "</p>" : "") +
        (marea ? '<p class="pp-sub">Tabla de marea</p><ul class="pp-marea">' + marea + "</ul>" : "") +
        (p.estado_playa ? '<p class="pp-estado">Estado de playa: <span>' + esc(p.estado_playa) + "</span></p>" : "") +
        '<p class="nota">Fuente: <a href="' + esc(p.fuente.url) + '" target="_blank" rel="noopener">' + esc(p.fuente.nombre) + "</a>. Datos extraídos a mano.</p>" +
        "</div>";
      const b = el.querySelector(".plegar");
      b.addEventListener("click", function () {
        const abierto = !el.classList.toggle("plegado");
        b.setAttribute("aria-expanded", String(abierto));
        b.textContent = abierto ? "−" : "+";
        b.setAttribute("aria-label", abierto ? "Achicar el pronóstico" : "Ver el pronóstico completo");
      });
      el.hidden = false;
    })
    .catch(function () { el.hidden = true; });
})();
