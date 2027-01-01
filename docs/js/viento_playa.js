// Cartel "Viento en la playa" (pedido del Observatorio, 19/12/2026): reemplaza por ahora al cartel "Pronóstico de playa".
// La lectura, su fuente y cada cuánto se pide están en js/viento.js, que comparte con la portada.
(function () {
  "use strict";
  const el = document.getElementById("viento-playa");
  if (!el || !window.VientoPuerto) return;
  const V = window.VientoPuerto;

  V.seguir(function (x) {
    const pie = '<p class="nota">Fuente: <a href="' + V.FUENTE + '" target="_blank" rel="noopener">Metocean, Consorcio de Gestión del Puerto de Quequén</a>. ' +
      "Anemómetro de la escollera sur. Se actualiza cada 10 minutos.</p>";
    const u = x.lectura;
    el.classList.toggle("viejo", x.vieja);
    if (!u) {
      el.innerHTML = '<p class="vp-titulo"><strong>Viento</strong> <span class="vp-sin">sin dato por ahora' + (x.error ? " (no se pudo consultar el anemómetro)" : "") + "</span></p>" + pie;
    } else if (x.vieja) {
      el.innerHTML = '<p class="vp-titulo"><strong>Viento</strong> <span class="vp-sin">sin lectura reciente</span></p>' +
        '<p class="vp-detalle">Última lectura: ' + V.rumbo(u.d) + " " + V.kmh(u.v) + ", a las " + V.hora(u.ms) + ". No es el viento de ahora.</p>" + pie;
    } else {
      el.innerHTML = '<p class="vp-titulo"><strong>Viento ' + V.rumbo(u.d) + " " + V.kmh(u.v) + '</strong></p>' +
        '<p class="vp-detalle">Medido a las ' + V.hora(u.ms) + " (hora de Necochea).</p>" + pie;
    }
    el.hidden = false;
  });
})();
