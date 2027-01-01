/* Mapa oficial de siniestros viales fatales (SAT-MV, Ministerio de Seguridad de la Nación, 2017-2025).
   Datos: docs/datos/sat_muertes_viales.geojson (solo partido de Necochea 06581, anonimizados,
   coordenadas redondeadas a 5 decimales). Independiente del relevamiento de prensa de 2026. */
(function () {
  "use strict";

  const contenedor = document.getElementById("sat-mapa");
  if (!contenedor || typeof L === "undefined") return;

  const selAnio = document.getElementById("sat-anio");
  const selModo = document.getElementById("sat-modo");
  const resumen = document.getElementById("sat-resumen");

  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  // Los colores salen de css/base.css y se vuelven a leer al cambiar entre modo claro y oscuro.
  const color = (nombre) => getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();

  const mapa = L.map(contenedor, {
    center: [-38.55, -58.74],
    zoom: 12,
    scrollWheelZoom: false,
  });

  FondoMapa(mapa, {
    maxZoom: 18,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">colaboradores de OpenStreetMap</a> (ODbL) · SAT-MV, Ministerio de Seguridad de la Nación',
  });

  const capaLimite = L.layerGroup().addTo(mapa);
  const capaPuntos = L.layerGroup().addTo(mapa);
  let hechos = [];

  function popupHtml(p) {
    const fecha = (p.mes ? String(p.mes).padStart(2, "0") + "/" : "") + (p.anio || "");
    const filas = [];
    if (p.localidad) filas.push(["Localidad", p.localidad]);
    if (p.tipo_lugar) filas.push(["Vía", p.tipo_lugar]);
    if (p.modo) filas.push(["Tipo", p.modo]);
    if (p.victimas) filas.push(["Víctimas fatales", p.victimas]);
    if (p.vehiculo_victima) filas.push(["Vehículo/rol víctima", p.vehiculo_victima]);
    if (p.clima && p.clima.toLowerCase() !== "sin determinar") filas.push(["Clima", p.clima]);
    if (p.semaforo && p.semaforo.toLowerCase() !== "sin determinar") filas.push(["Semáforo", p.semaforo]);
    return (
      '<div class="sat-popup">' +
        '<strong>Siniestro vial fatal · ' + esc(fecha) + '</strong>' +
        '<dl>' +
          filas.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join("") +
        '</dl>' +
        '<p class="sat-popup-fuente">Fuente: SAT-MV (Ministerio de Seguridad, vía datos.gob.ar)</p>' +
      '</div>'
    );
  }

  function dibujar(ajustar) {
    capaPuntos.clearLayers();
    const anio = selAnio.value;
    const modo = selModo.value;
    const filtrados = hechos.filter((f) => {
      const p = f.properties || {};
      if (anio && String(p.anio) !== anio) return false;
      if (modo && (p.modo || "") !== modo) return false;
      return true;
    });

    const marcadores = [];
    filtrados.forEach((f) => {
      const coords = f.geometry && f.geometry.coordinates;
      if (!coords || coords.length < 2) return;
      const p = f.properties || {};
      const m = L.circleMarker([coords[1], coords[0]], {
        radius: 6,
        color: color("--tinta"),
        weight: 1.5,
        fillColor: color("--acento"),
        fillOpacity: 0.8,
      }).bindPopup(popupHtml(p));
      m.addTo(capaPuntos);
      marcadores.push(m);
    });

    const victimas = filtrados.reduce((acc, f) => acc + ((f.properties && f.properties.victimas) || 0), 0);
    const suf = filtrados.length === 1 ? " hecho con coordenadas" : " hechos con coordenadas";
    resumen.textContent = filtrados.length + suf + (victimas ? " · " + victimas + " víctimas fatales" : "");

    if (ajustar && marcadores.length) {
      const grupo = L.featureGroup(marcadores);
      mapa.fitBounds(grupo.getBounds().pad(0.18), { maxZoom: 13 });
    }
  }

  function poblarFiltros() {
    const anios = Array.from(new Set(hechos.map((f) => f.properties && f.properties.anio).filter(Boolean))).sort();
    anios.forEach((a) => {
      const opt = document.createElement("option");
      opt.value = String(a);
      opt.textContent = String(a);
      selAnio.appendChild(opt);
    });
    const modos = Array.from(new Set(hechos.map((f) => f.properties && f.properties.modo).filter(Boolean))).sort();
    modos.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m;
      opt.textContent = m;
      selModo.appendChild(opt);
    });
  }

  fetch("datos/limite.geojson")
    .then((r) => (r.ok ? r.json() : null))
    .then((geo) => {
      if (!geo) return;
      const estilo = () => ({ color: color("--tinta"), weight: 1.4, opacity: 0.55, dashArray: "6 4", fill: false });
      const limite = L.geoJSON(geo, { interactive: false, style: estilo }).addTo(capaLimite);
      window.addEventListener("observatorio:tema-cambio", () => limite.setStyle(estilo()));
    })
    .catch(() => {});

  fetch("datos/sat_muertes_viales.geojson")
    .then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then((geo) => {
      hechos = (geo && geo.features) || [];
      poblarFiltros();
      dibujar(true);
    })
    .catch(() => {
      resumen.textContent = "No se pudo cargar el archivo de datos oficiales.";
    });

  selAnio.addEventListener("change", () => dibujar(true));
  selModo.addEventListener("change", () => dibujar(true));
  window.addEventListener("observatorio:tema-cambio", () => dibujar(false));
})();
