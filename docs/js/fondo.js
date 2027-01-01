/* Mapa de fondo de OpenStreetMap, para los mapas de riesgo, de playa y de siniestros. En modo claro se ve tal cual llega.
 * En modo oscuro (pedido del Observatorio, 31/12/2026) cada tesela se repinta en el navegador con la paleta del sitio: el
 * fondo pasa a azul petróleo y los nombres a casi blanco, y agua, bosques y rutas conservan su tono. No se piden otras
 * teselas ni se guardan. Se usa así:  FondoMapa(mapa, { maxZoom: 19, attribution: "…" }) */
(() => {
  "use strict";
  const oscuro = () => document.documentElement.dataset.tema === "oscuro";

  // Escala de grises del original (0: blanco, 255: negro) llevada a la paleta oscura.
  const PASOS = [[0, 0x0a202b], [15, 0x0f2c39], [32, 0x1b3f4e], [52, 0x274d5d], [102, 0x638594], [140, 0xb0c6cf], [185, 0xdfe9ee], [255, 0xf4fafc]];
  const RAMPA = new Uint8Array(256 * 3);
  for (let i = 0, p = 0; i < 256; i++) {
    while (i > PASOS[p + 1][0]) p++;
    const [a, ca] = PASOS[p], [b, cb] = PASOS[p + 1], t = (i - a) / (b - a);
    [16, 8, 0].forEach((s, k) => { RAMPA[i * 3 + k] = Math.round(((ca >> s) & 255) * (1 - t) + ((cb >> s) & 255) * t); });
  }

  function repintar(ctx, lado) {
    const imagen = ctx.getImageData(0, 0, lado, lado), d = imagen.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], luz = 0.299 * r + 0.587 * g + 0.114 * b;
      // Las rutas y avenidas son claras y cálidas: se levantan para que no se pierdan contra el fondo.
      const calido = Math.max(0, (r + g) / 2 - b - 24) * 1.25;
      const n = Math.min(255, Math.round(255 - luz + calido)) * 3;
      d[i] = RAMPA[n] + (r - luz) * 0.72; d[i + 1] = RAMPA[n + 1] + (g - luz) * 0.72; d[i + 2] = RAMPA[n + 2] + (b - luz) * 0.72;
    }
    ctx.putImageData(imagen, 0, 0);
  }

  const Fondo = L.TileLayer.extend({
    // Los mapas usan medios niveles de zoom. Leaflet los resuelve achicando teselas del nivel siguiente, y los nombres
    // quedan ilegibles; acá se agrandan las del nivel anterior.
    _setView(centro, zoom, sinPodar, sinPedir) {
      const medio = Math.abs(zoom % 1 - 0.5) < 0.01;
      L.TileLayer.prototype._setView.call(this, centro, medio ? zoom - 0.01 : zoom, sinPodar, sinPedir);
      if (medio) this._setZoomTransforms(centro, zoom);
    },
    createTile(coords, listo) {
      if (!oscuro()) return L.TileLayer.prototype.createTile.call(this, coords, listo);
      const lado = this.getTileSize().x, lienzo = document.createElement("canvas"), url = this.getTileUrl(coords);
      lienzo.width = lienzo.height = lado;
      lienzo.setAttribute("role", "presentation");
      const ctx = lienzo.getContext("2d", { willReadFrequently: true });
      const pedir = (conPermiso) => {
        const img = new Image();
        if (conPermiso) img.crossOrigin = "anonymous";
        img.onload = () => {
          ctx.drawImage(img, 0, 0, lado, lado);
          try { repintar(ctx, lado); } catch (e) { lienzo.classList.add("tesela-invertida"); }
          lienzo.complete = true;                 // Leaflet lo mira para no borrar la tesela mientras cambia el zoom
          listo(null, lienzo);
        };
        // Si el servidor no permite leer los píxeles, se muestra igual, oscurecida con un filtro.
        img.onerror = () => { if (conPermiso) pedir(false); else listo(new Error("tesela"), lienzo); };
        img.src = url;
      };
      pedir(true);
      return lienzo;
    },
  });

  window.FondoMapa = (mapa, opciones) => {
    const capa = new Fondo("https://tile.openstreetmap.org/{z}/{x}/{y}.png", opciones).addTo(mapa);
    // Se quita y se vuelve a poner: redraw() de Leaflet 1.9.4 pide teselas inexistentes cuando el zoom es fraccionario.
    window.addEventListener("observatorio:tema-cambio", () => capa.remove().addTo(mapa));
    return capa;
  };
})();
