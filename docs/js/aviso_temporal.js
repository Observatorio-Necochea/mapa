// Avisos con fecha (clase .aviso-temporal, atributos data-desde y data-hasta, AAAA-MM-DD, ambos inclusive;
// sin data-hasta, el aviso no vence). Se muestran solo en ese plazo, contado en fecha de Necochea, sin depender de la zona
// horaria del aparato; pasado el plazo desaparecen solos. La cruz los cierra hasta la próxima visita.
(function () {
  "use strict";
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  document.querySelectorAll(".aviso-temporal").forEach(function (el) {
    const desde = el.dataset.desde, hasta = el.dataset.hasta;
    el.hidden = !(desde && hoy >= desde && (!hasta || hoy <= hasta));
    if (el.id === "aviso-estacionamiento" && window.matchMedia("(max-width: 760px)").matches) el.open = false;
    const b = el.querySelector(".cerrar");
    if (b) b.addEventListener("click", function () { el.hidden = true; });
  });
})();
