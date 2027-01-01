// Viento medido en el Puerto Quequén: una sola lectura para todo el sitio (la usan js/viento_playa.js y la portada).
// Toma la última lectura del anemómetro (Metocean, Consorcio de Gestión del Puerto de Quequén), que el Observatorio ubica en
// la escollera sur. La pide el navegador de cada visitante cada 10 minutos, también al pasar de una página a otra; nada
// se guarda en el repositorio y no se estima nada: si el dato falta o es viejo, se avisa.
// Los grados dicen desde dónde sopla (comprobado el 31/12/2026, DATOS.md sección 41).
(function () {
  "use strict";
  // La API pública que usa el propio tablero de Metocean (cantHours=1: solo la última hora, una lectura por minuto).
  const PRINCIPAL = "https://server.puertoquequenmetocean.com/wind?cantHours=1";
  const RESPALDO = "https://api.puertoquequenmetocean.com/wind?cantHours=1";
  const CADA = 10 * 60 * 1000; // se actualiza cada 10 minutos
  const VIEJO = 30 * 60 * 1000; // pasada media hora sin lectura nueva, no se muestra como "viento de ahora"
  const FUENTE = "https://www.puertoquequenmetocean.com/wind";
  const GUARDADO = "observatorio-viento"; // última lectura, en este navegador, para no pedirla de nuevo en cada página

  // Rumbo en 16 sectores, con los mismos cortes que usa el tablero de Metocean para nombrar los grados.
  const RUMBOS = ["NORTE", "NORTE-NORESTE", "NORESTE", "ESTE-NORESTE", "ESTE", "ESTE-SURESTE", "SURESTE", "SUR-SURESTE",
    "SUR", "SUR-SUROESTE", "SUROESTE", "OESTE-SUROESTE", "OESTE", "OESTE-NOROESTE", "NOROESTE", "NORTE-NOROESTE"];
  function sector(grados) {
    return Math.round((((grados % 360) + 360) % 360) / 22.5) % 16;
  }
  function hora(ms) {
    return new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
  }
  // El respaldo trae la hora local de Necochea ("2026/12/19 07:41"); el principal, ISO en UTC.
  function aMs(t) {
    const m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/.exec(t);
    return m ? Date.parse(m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5] + ":00-03:00") : Date.parse(t);
  }
  function valida(u) {
    return !!u && isFinite(u.ms) && isFinite(u.v) && isFinite(u.d) && u.v >= 0;
  }
  function ultima(lista) {
    let mejor = null;
    (Array.isArray(lista) ? lista : []).forEach(function (x) {
      if (!x || x.speed == null || x.direction == null) return;
      const u = { ms: aMs(x.dateTime), v: Number(x.speed), d: Number(x.direction) };
      if (valida(u) && (!mejor || u.ms > mejor.ms)) mejor = u;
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

  let lectura = null, pedidoEn = 0, estado = "espera", enCurso = false;
  const oyentes = [];
  try {
    const g = JSON.parse(localStorage.getItem(GUARDADO));
    if (g && valida(g.lectura) && g.pedidoEn <= Date.now() && Date.now() - g.pedidoEn < CADA) { lectura = g.lectura; pedidoEn = g.pedidoEn; estado = "ok"; }
  } catch (e) { /* sin memoria del navegador se pide y listo */ }

  // Lo que recibe cada oyente: lectura { ms, v (km/h), d (grados) } o null, si ya es vieja y si falló la consulta.
  function ahora() {
    return { lectura: lectura, vieja: !lectura || Date.now() - lectura.ms > VIEJO, error: estado === "error" };
  }
  function avisar() { oyentes.forEach(function (f) { f(ahora()); }); }
  function actualizar() {
    if (enCurso) return;
    enCurso = true;
    pedir(PRINCIPAL).catch(function () { return pedir(RESPALDO); }).then(function (u) {
      lectura = u; estado = "ok"; pedidoEn = Date.now();
      try { localStorage.setItem(GUARDADO, JSON.stringify({ lectura: lectura, pedidoEn: pedidoEn })); } catch (e) { /* ídem */ }
    }).catch(function () { estado = "error"; }).then(function () { enCurso = false; avisar(); });
  }
  function programar() {
    setTimeout(function () { actualizar(); setInterval(actualizar, CADA); }, estado === "ok" ? Math.max(0, pedidoEn + CADA - Date.now()) : 0);
  }
  // Un celular que estuvo en segundo plano no ejecuta el reloj: al volver se pide de nuevo.
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && oyentes.length && Date.now() - pedidoEn > CADA) actualizar();
  });

  const kmh = (v) => v.toFixed(1).replace(".", ",") + " km/h";     // coma decimal
  window.VientoPuerto = { kmh,
    FUENTE: FUENTE,
    hora: hora,
    sector: sector,
    rumbo: function (grados) { return RUMBOS[sector(grados)]; },
    ahora: ahora,
    seguir: function (f) {
      oyentes.push(f);
      if (oyentes.length === 1) programar();
      if (estado !== "espera") f(ahora());
    },
  };
})();
