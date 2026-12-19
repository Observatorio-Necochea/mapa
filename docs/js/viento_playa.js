// Viento en la playa (pedido de Sebastián, 19/12/2026): reemplaza por ahora al cartel "Pronóstico de playa".
// Muestra la última lectura del anemómetro del Puerto Quequén (Metocean, Consorcio de Gestión del Puerto de
// Quequén), que Sebastián ubica en la escollera sur. Se pide desde el navegador de cada visitante cada 10
// minutos; nada se guarda en el repositorio y no se estima nada: si el dato falta o es viejo, el cartel lo dice.
(function () {
  "use strict";
  const el = document.getElementById("viento-playa");
  if (!el) return;

  // La API pública que usa el propio tablero de Metocean (cantHours=1: solo la última hora, una lectura por minuto).
  const PRINCIPAL = "https://server.puertoquequenmetocean.com/wind?cantHours=1";
  const RESPALDO = "https://api.puertoquequenmetocean.com/wind?cantHours=1";
  const CADA = 10 * 60 * 1000; // se actualiza cada 10 minutos
  const VIEJO = 30 * 60 * 1000; // pasada media hora sin lectura nueva, no se muestra como "viento de ahora"
  const FUENTE = "https://www.puertoquequenmetocean.com/wind";

  // Rumbo en 16 sectores, con los mismos cortes que usa el tablero de Metocean para nombrar los grados.
  const RUMBOS = ["NORTE", "NORTE-NORESTE", "NORESTE", "ESTE-NORESTE", "ESTE", "ESTE-SURESTE", "SURESTE", "SUR-SURESTE",
    "SUR", "SUR-SUROESTE", "SUROESTE", "OESTE-SUROESTE", "OESTE", "OESTE-NOROESTE", "NOROESTE", "NORTE-NOROESTE"];
  function rumbo(grados) {
    return RUMBOS[Math.round((((grados % 360) + 360) % 360) / 22.5) % 16];
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function hora(ms) {
    return new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
  }
  // El respaldo trae la hora local de Necochea ("2026/12/19 07:41"); el principal, ISO en UTC.
  function aMs(t) {
    const m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/.exec(t);
    return m ? Date.parse(m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5] + ":00-03:00") : Date.parse(t);
  }
  function ultima(lista) {
    let mejor = null;
    (Array.isArray(lista) ? lista : []).forEach(function (x) {
      const ms = aMs(x && x.dateTime);
      const v = Number(x && x.speed);
      const d = Number(x && x.direction);
      if (!isFinite(ms) || !isFinite(v) || !isFinite(d) || v < 0) return;
      if (!mejor || ms > mejor.ms) mejor = { ms: ms, v: v, d: d };
    });
    return mejor;
  }
  function pedir(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (lista) {
      const u = ultima(lista);
      if (!u) throw new Error("sin lecturas");
      return u;
    });
  }

  let ultimoBueno = null;

  function pintar(estado) {
    const pie = '<p class="nota">Fuente: <a href="' + FUENTE + '" target="_blank" rel="noopener">Metocean, Consorcio de Gestión del Puerto de Quequén</a>. ' +
      "Anemómetro de la escollera sur. Se actualiza cada 10 minutos.</p>";
    const u = ultimoBueno;
    const viejo = !u || Date.now() - u.ms > VIEJO;
    el.classList.toggle("viejo", viejo);
    if (!u) {
      el.innerHTML = '<p class="vp-titulo"><strong>Viento</strong> <span class="vp-sin">sin dato por ahora' + (estado === "error" ? " (no se pudo consultar el anemómetro)" : "") + "</span></p>" + pie;
    } else if (viejo) {
      el.innerHTML = '<p class="vp-titulo"><strong>Viento</strong> <span class="vp-sin">sin lectura reciente</span></p>' +
        '<p class="vp-detalle">Última lectura: ' + esc(rumbo(u.d)) + " " + u.v.toFixed(1) + " km/h, a las " + hora(u.ms) + ". No es el viento de ahora.</p>" + pie;
    } else {
      el.innerHTML = '<p class="vp-titulo"><strong>Viento ' + esc(rumbo(u.d)) + " " + u.v.toFixed(1) + ' km/h</strong></p>' +
        '<p class="vp-detalle">Medido a las ' + hora(u.ms) + " (hora de Necochea).</p>" + pie;
    }
    el.hidden = false;
  }

  function actualizar() {
    pedir(PRINCIPAL).catch(function () { return pedir(RESPALDO); }).then(function (u) {
      ultimoBueno = u;
      pintar("ok");
    }).catch(function () { pintar("error"); });
  }

  actualizar();
  setInterval(actualizar, CADA);
  // Un celular que estuvo en segundo plano no ejecuta el reloj: al volver se pide de nuevo.
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && (!ultimoBueno || Date.now() - ultimoBueno.ms > CADA)) actualizar();
  });
})();
