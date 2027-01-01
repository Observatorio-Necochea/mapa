/* Pronóstico para Necochea en la portada (pedido del Observatorio, 09/12/2026), con datos de Open-Meteo
 * (https://open-meteo.com, licencia CC BY 4.0, uso no comercial gratuito). Lo pide el navegador de cada visitante:
 * el repositorio no guarda pronósticos. Es un pronóstico de modelo, no el oficial del SMN (que no se puede leer
 * desde el entorno del proyecto: ver DATOS.md, sección 32). Ante una alerta, vale lo que diga el SMN.
 * Íconos: dibujos de Lucide (vendor/lucide/iconos.js) con un color por parte (sol, nube, lluvia, rayo).
 */
(function () {
  "use strict";

  // Necochea - Quequén según las localidades del IGN (docs/datos/localidades.geojson).
  const LAT = -38.55446, LON = -58.73924;
  const URL_API = "https://api.open-meteo.com/v1/forecast?latitude=" + LAT + "&longitude=" + LON +
    "&current=temperature_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,wind_gusts_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum" +
    "&timezone=America%2FArgentina%2FBuenos_Aires&forecast_days=4&wind_speed_unit=kmh";
  const GUARDADO = "pronostico-necochea";

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Color de cada parte del dibujo (--p-… en css/base.css, uno para cada modo): S sol, M luna, C nube, R lluvia, L rayo, F niebla, H granizo, N nieve, W viento.
  const COLOR = { S: "sol", M: "luna", C: "nube", R: "lluvia", L: "rayo", F: "nube", H: "hielo", N: "hielo", W: "viento" };
  // Para cada ícono de Lucide, el color de cada uno de sus trazos, en el orden en que vienen.
  const PARTES = {
    "sun": "SSSSSSSSS", "moon": "M", "cloud-sun": "SSSSSC", "cloud-moon": "CM", "cloud": "C", "cloud-fog": "CFF",
    "cloud-drizzle": "CRRRRRR", "cloud-rain": "CRRR", "cloud-sun-rain": "SSSSSCRR", "cloud-moon-rain": "RMCR",
    "cloud-lightning": "CL", "cloud-hail": "CRRHHRH", "snowflake": "NNNNNNNNNNNN", "wind": "WWW", "droplet": "R",
  };

  function icono(nombre, tam, titulo) {
    const trazos = (window.ICONOS || {})[nombre];
    if (!trazos) return "";
    const partes = PARTES[nombre] || "";
    let i = 0;
    const coloreado = trazos.replace(/<(path|circle|line|rect|polyline)\b/g, function (m) {
      const c = COLOR[partes[i++]];
      return m + (c ? ' style="stroke:var(--p-' + c + ')"' : ' stroke="currentColor"');
    });
    return '<svg class="pron-icono" viewBox="0 0 24 24" width="' + tam + '" height="' + tam + '" fill="none" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" ' + (titulo ? 'role="img" aria-label="' + esc(titulo) + '"' : 'aria-hidden="true"') + ">" +
      coloreado + "</svg>";
  }

  // Códigos de tiempo de la OMM (los que usa Open-Meteo): texto y dibujo de día y de noche.
  function tiempo(codigo, dia) {
    const c = Number(codigo);
    const sol = dia === false ? "moon" : "sun", nubeSol = dia === false ? "cloud-moon" : "cloud-sun";
    const lluviaSol = dia === false ? "cloud-moon-rain" : "cloud-sun-rain";
    const T = {
      0: ["Despejado", sol], 1: ["Mayormente despejado", sol], 2: ["Parcialmente nublado", nubeSol], 3: ["Nublado", "cloud"],
      45: ["Niebla", "cloud-fog"], 48: ["Niebla con escarcha", "cloud-fog"],
      51: ["Llovizna débil", "cloud-drizzle"], 53: ["Llovizna", "cloud-drizzle"], 55: ["Llovizna intensa", "cloud-drizzle"],
      56: ["Llovizna helada", "cloud-drizzle"], 57: ["Llovizna helada", "cloud-drizzle"],
      61: ["Lluvia débil", "cloud-rain"], 63: ["Lluvia", "cloud-rain"], 65: ["Lluvia intensa", "cloud-rain"],
      66: ["Lluvia helada", "cloud-rain"], 67: ["Lluvia helada", "cloud-rain"],
      71: ["Nevada débil", "snowflake"], 73: ["Nevada", "snowflake"], 75: ["Nevada intensa", "snowflake"], 77: ["Granos de nieve", "snowflake"],
      80: ["Chaparrones débiles", lluviaSol], 81: ["Chaparrones", lluviaSol], 82: ["Chaparrones intensos", "cloud-rain"],
      85: ["Chaparrones de nieve", "snowflake"], 86: ["Chaparrones de nieve", "snowflake"],
      95: ["Tormenta", "cloud-lightning"], 96: ["Tormenta con granizo", "cloud-hail"], 99: ["Tormenta con granizo", "cloud-hail"],
    };
    const r = T[c] || ["Sin dato", "cloud"];
    return { texto: r[0], icono: r[1] };
  }

  const RUMBOS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
  function rumbo(grados) {
    return grados == null ? "" : RUMBOS[Math.round(((Number(grados) % 360) + 360) % 360 / 45) % 8];
  }
  const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  function dia(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    if (!m) return esc(iso);
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return DIAS[d.getUTCDay()] + " " + (+m[3]);
  }
  function hora(iso) {
    const m = /T(\d{2}:\d{2})/.exec(iso || "");
    return m ? m[1] : "";
  }
  const entero = (v) => (v == null || isNaN(v) ? "s/d" : Math.round(v));

  function bloque(d, guardado) {
    const a = d.current || {}, dd = d.daily || {};
    const t = tiempo(a.weather_code, a.is_day !== 0);
    const viento = a.wind_speed_10m == null ? "" : "Viento " + entero(a.wind_speed_10m) + " km/h" +
      (rumbo(a.wind_direction_10m) ? " del " + rumbo(a.wind_direction_10m) : "") +
      (a.wind_gusts_10m != null ? ", ráfagas de " + entero(a.wind_gusts_10m) : "");
    // Los días siguientes (el primero de "daily" es hoy).
    const dias = (dd.time || []).slice(1, 4).map(function (f, k) {
      const i = k + 1, td = tiempo((dd.weather_code || [])[i], true);
      const prob = (dd.precipitation_probability_max || [])[i];
      const mm = (dd.precipitation_sum || [])[i];
      return '<li class="pron-dia"><span class="pron-nombre">' + esc(dia(f)) + "</span>" + icono(td.icono, 30, td.texto) +
        '<span class="pron-temp"><b>' + entero((dd.temperature_2m_max || [])[i]) + "°</b> " + entero((dd.temperature_2m_min || [])[i]) + "°</span>" +
        (prob != null ? '<span class="pron-lluvia" title="Probabilidad de lluvia' + (mm ? " y milímetros estimados" : "") + '">' + icono("droplet", 12) + entero(prob) + "%" +
          (mm ? " · " + String(Math.round(mm * 10) / 10).replace(".", ",") + " mm" : "") + "</span>" : "") +
        "</li>";
    }).join("");
    return '<h3 class="pron-titulo">Pronóstico para Necochea</h3>' +
      '<div class="pron-cuerpo">' +
      '<div class="pron-ahora">' + icono(t.icono, 44, t.texto) +
      '<div><span class="pron-grados">' + entero(a.temperature_2m) + "°</span>" +
      '<span class="pron-estado">' + esc(t.texto) + (a.time ? " · " + esc(hora(a.time)) : "") + "</span>" +
      (viento ? '<span class="pron-viento">' + icono("wind", 13) + esc(viento) + "</span>" : "") + "</div></div>" +
      (dias ? '<ul class="pron-dias">' + dias + "</ul>" : "") +
      "</div>" +
      '<p class="pron-nota">' + (guardado ? "Sin conexión: pronóstico guardado de las " + esc(hora(a.time)) + ". " : "") +
      'Pronóstico de modelo de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> ' +
      '(<a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">CC BY 4.0</a>); ' +
      "no es el pronóstico oficial del SMN. Ante una alerta, vale lo que diga el SMN.</p>";
  }

  function leerGuardado() {
    try { return JSON.parse(localStorage.getItem(GUARDADO) || "null"); } catch (e) { return null; }
  }
  function guardar(d) {
    try { localStorage.setItem(GUARDADO, JSON.stringify(d)); } catch (e) { /* sin almacenamiento: no pasa nada */ }
  }

  /* Monta el bloque en "el"; lo refresca cada 30 minutos. "alCambiar" se llama después de cada dibujo.
   * Si no hay conexión ni copia guardada, el bloque queda oculto: no se muestra un pronóstico vacío. */
  function montar(el, alCambiar) {
    function dibujar(d, guardado) {
      el.innerHTML = bloque(d, guardado);
      el.hidden = false;
      if (alCambiar) alCambiar();
    }
    function refrescar() {
      return fetch(URL_API).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (d) {
        if (!d || !d.current) throw new Error("respuesta sin pronóstico");
        guardar(d);
        dibujar(d, false);
      }).catch(function () {
        // Sin conexión o sin respuesta: la última copia, solo si tiene menos de 12 horas.
        const g = leerGuardado();
        const edad = g && g.current ? Date.now() - Date.parse(g.current.time + ":00-03:00") : Infinity;
        if (edad < 12 * 3600 * 1000) dibujar(g, true);
      });
    }
    const primera = refrescar();
    setInterval(refrescar, 30 * 60 * 1000);
    window.addEventListener("online", refrescar);
    return primera;
  }

  window.PronosticoNecochea = { montar: montar, bloque: bloque, tiempo: tiempo, icono: icono, rumbo: rumbo };
})();
