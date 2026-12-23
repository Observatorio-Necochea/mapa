/* Service worker del mapa para la gestión del riesgo.
 * Guarda solo archivos del propio sitio (páginas, estilos, código y capas).
 * Estrategia: primero la red (revalidando siempre con el servidor), y si no
 * hay conexión, la copia guardada; así una actualización se ve apenas hay red.
 * Las teselas del mapa de fondo (tile.openstreetmap.org) no se interceptan
 * ni se guardan: la política de uso de OpenStreetMap prohíbe el uso sin
 * conexión y la descarga anticipada.
 */
const CACHE = "mapa-riesgos-v194";
const BASE = [
  "./",
  "index.html",
  "mapa.html",
  "playa.html",
  "seguridad.html",
  "seguridad-vial.html",
  "robos-vehiculos.html",
  "css/robos.css",
  "js/robos_vehiculos.js",
  "datos/robos_vehiculos.json",
  "css/seguridad.css",
  "js/seguridad.js",
  "js/siniestros.js",
  "datos/portada.json",
  "metodologia.html",
  "css/estilo.css",
  "css/menu.css",
  "js/menu.js",
  "js/mapa.js",
  "js/metodologia.js",
  "js/alertas.js",
  "js/pronostico.js",
  "js/observaciones.js",
  "js/viento_playa.js",
  "js/aviso_temporal.js",
  "datos/alertas_smn.json",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/leaflet.css",
  "vendor/lucide/iconos.js",
  "vendor/josefin-sans/josefin-sans-latin-600-normal.woff2",
  "vendor/josefin-sans/josefin-sans-latin-700-normal.woff2",
  "datos/capas.json",
  "datos/limite.geojson",
  "manifest.webmanifest",
  "iconos/icono.svg",
  "iconos/icono-192.png",
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== "GET" || url.origin !== self.location.origin) return;
  // El audio de los informes va directo a la red: el navegador lo pide por partes (Range) y esas respuestas no se guardan.
  if (url.pathname.endsWith(".mp3")) return;
  // "no-cache": el navegador pregunta al servidor si el archivo cambió en lugar de usar su copia HTTP
  // (GitHub Pages permite guardarla 10 minutos). Sin esto, una versión nueva tardaba en verse.
  // Una navegación no admite opciones sobre el pedido original: se arma uno nuevo con la misma URL.
  // Esto vale también para datos/alertas_smn.json: primero la red y la copia guardada solo sin conexión.
  const pedido = evento.request.mode === "navigate"
    ? new Request(url.href, { cache: "no-cache", credentials: "same-origin" })
    : new Request(evento.request, { cache: "no-cache" });
  evento.respondWith(
    fetch(pedido)
      .then((respuesta) => {
        if (respuesta.ok) {
          const copia = respuesta.clone();
          caches.open(CACHE).then((c) => c.put(evento.request, copia));
        }
        return respuesta;
      })
      .catch(() => caches.match(evento.request).then((r) => r || caches.match("mapa.html")))
  );
});
