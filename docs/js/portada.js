/* Portada: datos del momento, mapa animado del partido, título de arena y la ola que rompe (js/mar.js).
 * El mapa sale de datos/portada.json, que arma scripts/armar_portada.py con capas ya verificadas. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const raiz = document.documentElement;

  // ---------- Alertas, observación y pronóstico ----------
  const elAlertas = $("alertas"), elPronostico = $("pronostico");
  function marcarAlertas() {
    elAlertas.classList.toggle("con-vigente", !!elAlertas.querySelector(".alerta-cabeza"));
    elAlertas.classList.toggle("con-vigente-alta", !!elAlertas.querySelector(".sev-severa, .sev-extrema"));
  }
  if (window.AlertasSMN) AlertasSMN.montar(elAlertas, marcarAlertas).then(marcarAlertas);
  if (window.ObservacionesObservatorio) ObservacionesObservatorio.montar($("observacion"));
  if (window.PronosticoNecochea) {
    PronosticoNecochea.montar(elPronostico).then(() => {
      if (!elPronostico.querySelector(".pron-cuerpo")) {
        elPronostico.innerHTML = '<h3 class="pron-titulo">Pronóstico para Necochea</h3><p>El pronóstico no está disponible en este momento.</p>';
      }
    });
  }
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

  // ---------- Presentación en audio ----------
  const voz = $("audio-presentacion");
  {
    const boton = $("btn-audio-presentacion"), tiempo = $("tiempo-audio-presentacion"), progreso = $("progreso-audio-presentacion"), error = $("error-audio-presentacion");
    const formato = (s) => { const v = Number.isFinite(s) ? Math.floor(s) : 0; return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };
    const alDia = () => {
      tiempo.textContent = `${formato(voz.currentTime)} / ${formato(Number.isFinite(voz.duration) ? voz.duration : Number(progreso.max))}`;
      progreso.value = String(voz.currentTime || 0);
      progreso.style.setProperty("--avance", `${100 * (voz.currentTime || 0) / Number(progreso.max)}%`);
    };
    const estado = (suena) => {
      boton.setAttribute("aria-pressed", String(suena));
      boton.setAttribute("aria-label", `${suena ? "Pausar" : "Reproducir"} presentación del Observatorio`);
    };
    boton.addEventListener("click", () => {
      if (!voz.paused) { voz.pause(); return; }
      error.hidden = true;
      voz.play().catch(() => { error.hidden = false; });
    });
    voz.addEventListener("play", () => estado(true));
    voz.addEventListener("pause", () => estado(false));
    voz.addEventListener("loadedmetadata", () => { progreso.max = String(voz.duration); alDia(); });
    voz.addEventListener("timeupdate", alDia);
    voz.addEventListener("ended", () => { voz.currentTime = 0; alDia(); estado(false); });
    voz.addEventListener("error", () => { error.hidden = false; });
    progreso.addEventListener("input", () => { voz.currentTime = Number(progreso.value); alDia(); });
  }

  // ---------- Reloj de la escena: lo comparten la imagen y el sonido ----------
  const tapa = $("tapa"), escena = $("escena"), titulo = $("titulo"), lectura = $("lectura");
  const cMapa = $("lienzo"), cArena = $("arena"), ctx = cMapa.getContext("2d"), xArena = cArena.getContext("2d");
  const mar = window.MarPortada ? MarPortada.crear($("mar")) : null;
  const CICLO = window.MarPortada ? MarPortada.CICLO : 9;
  let reloj = CICLO * 0.12, apuro = 0;             // segundos del mar; "apuro" adelanta la ola al prender el sonido
  const lerp01 = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const suave = (x) => x * x * (3 - 2 * x);
  const azar = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

  // ---------- Viento: la veleta y la arena siguen la última lectura del anemómetro del puerto (js/viento.js) ----------
  // Sin lectura, o si tiene más de 30 minutos, la arena queda con BRISA, que es solo un dibujo y así lo dice el cartel.
  // desde: grados de donde viene el viento (0 norte, 90 este; el mapa tiene el norte arriba). fuerza: de 0 (calma) a 1 (temporal).
  const BRISA = { desde: 112, fuerza: 0.3, kmh: 0, medido: 0 };
  // Hasta unos 20 km/h la arena casi no se levanta; con 35 vuela y con 50 o más corre en velos.
  const fuerzaDe = (kmh) => 1 - Math.exp(-Math.pow(kmh / 28, 1.5));
  const VIENTO = { ...BRISA };                      // lo que se dibuja: va de una lectura a la otra de a poco
  let meta = BRISA, hayViento = false;
  let pendiente = -0.25;                            // la de la costa en pantalla; se mide en medir()
  const aire = { x: 0, y: 0, soplo: 0, rafaga: 0 };
  // Lo que ese viento hace en el mar: ovejitas y olas más rápidas cuando sopla del mar (el Observatorio, 1/1/2027). Es una
  // deducción a partir del viento medido, no una medición del mar; los cortes y sus fuentes están en DATOS.md, sección 41.
  // Sin lectura reciente, el mar queda como siempre: medido 0, ritmo 1, borreguitos fijos.
  aire.mar = { medido: 0, cuantas: 0, desde: 200, picado: 1, ritmo: 1, lento: CICLO * 0.12, corre: [0, 0], va: [0, -1] };
  // Por debajo de 12 km/h ninguna cresta rompe; de 12 a 19 alguna; desde 20, muchas; con 50, todo el mar.
  const ovejitasDe = (kmh) => Math.pow(lerp01(kmh, 12, 50), 0.8);
  function mover(dt, apurado) {
    const m = aire.mar, h = Math.hypot(1, pendiente), mixto = 1 - Math.exp(-dt / 20);
    const haciaTierra = (aire.x * pendiente - aire.y) / h, alLargo = (aire.x + aire.y * pendiente) / h;   // 1: viene derecho del mar
    const delMar = suave(lerp01(haciaTierra, -0.05, 0.6)), sopla = ovejitasDe(VIENTO.kmh);
    m.medido = VIENTO.medido;
    // De tierra el mar recién empieza a picarse lejos de la costa: pocas y al fondo.
    m.cuantas = VIENTO.medido * sopla * (0.14 + 0.86 * delMar);
    m.desde = 200 - 170 * delMar;
    m.picado = 1 + VIENTO.medido * (0.9 * sopla * delMar - 0.25 * (1 - sopla * delMar));
    // El ritmo cambia despacio, así la ola que ya está por romper se oye a tiempo.
    const ritmo = 1 + 0.6 * VIENTO.medido * sopla * delMar;
    m.ritmo += (ritmo - m.ritmo) * (dt > 0 ? mixto : 1);
    const fuerte = (m.ritmo - 1) / 0.6, paso = dt * (1 + apurado);
    m.lento = (m.lento + paso * (1 + 1.1 * fuerte)) % 6144;
    const x = 0.55 * alLargo, y = -haciaTierra, n = Math.hypot(x, y) || 1, v = 11 + 15 * fuerte;
    m.va = [x / n, y / n];
    m.corre = [(m.corre[0] + m.va[0] * v * dt) % 49152, (m.corre[1] + m.va[1] * v * dt) % 24576];      // múltiplos del tablero: no se nota la vuelta
  }
  let tiempoAire = 3.4;
  const giro = (de, a) => ((a - de + 540) % 360 + 360) % 360 - 180;     // el camino más corto entre dos rumbos
  function soplar(dt) {
    const paso = 1 - Math.exp(-dt / 5);
    VIENTO.desde += giro(VIENTO.desde, meta.desde) * paso; for (const q of ["fuerza", "kmh", "medido"]) VIENTO[q] += (meta[q] - VIENTO[q]) * paso;
    const g = VIENTO.desde * Math.PI / 180;
    aire.x = -Math.sin(g); aire.y = Math.cos(g);    // la arena corre hacia el lado contrario
    tiempoAire += dt;
    // Ráfagas desparejas: tres vaivenes que no coinciden, con algún golpe más fuerte y ratos de casi nada.
    const s = tiempoAire, v = 0.5 + 0.27 * Math.sin(s * 0.83) + 0.19 * Math.sin(s * 1.91 + 1.3) + 0.12 * Math.sin(s * 0.31 + 4);
    aire.rafaga = VIENTO.fuerza * (0.38 + 0.87 * Math.max(0, Math.min(1, v)));
    aire.soplo += dt * (25 + 365 * aire.rafaga);
    if (aire.soplo > 40000 && aire.rafaga < 0.35) aire.soplo = 0;      // con números enormes el dibujo pierde precisión
    mover(dt, apuro);
  }

  soplar(0);
  const vientoListo = new Promise((listo) => {
    if (!window.VientoPuerto) { listo(); return; }
    const V = window.VientoPuerto, caja = $("viento"), aguja = $("aguja"), texto = $("viento-texto");
    let rumbo = null;
    V.seguir((x) => {
      const u = x.lectura, calma = u && u.v < 1;     // menos de 1 km/h es calma en la escala de Beaufort: no hay de dónde
      const fuente = `<p class="viento-fuente">Fuente: <a href="${V.FUENTE}" target="_blank" rel="noopener">Metocean, Puerto de Quequén</a></p>`;
      caja.classList.toggle("sin-lectura", x.vieja); caja.classList.toggle("calma", !!calma);
      if (x.vieja) {
        texto.innerHTML = `<p class="viento-titulo">Viento sin ${u ? "lectura reciente" : "dato por ahora"}</p><p>${u ? `Última: ${V.rumbo(u.d)} ${V.kmh(u.v)}, a las ${V.hora(u.ms)}.` : "No hay una lectura de la última media hora."}</p>${fuente}`;
        meta = BRISA;
      } else {
        texto.innerHTML = `<p class="viento-titulo">Viento ${calma ? "en CALMA" : V.rumbo(u.d)} <span>${V.kmh(u.v)}</span></p><p>Medido a las ${V.hora(u.ms)}.</p>${fuente}`;
        meta = { desde: calma ? VIENTO.desde : u.d, fuerza: fuerzaDe(u.v), kmh: u.v, medido: 1 };
        if (!calma) { rumbo = rumbo === null ? u.d : rumbo + giro(rumbo, u.d); aguja.style.transform = `rotate(${rumbo}deg)`; }    // señala de dónde viene
      }
      if (!hayViento) { Object.assign(VIENTO, meta); hayViento = true; soplar(0); }      // la primera lectura entra directo
      listo();
    });
  });

  let C = {};
  function leerColores() {
    const v = getComputedStyle(tapa), t = (n) => v.getPropertyValue(n).trim();
    const noche = raiz.dataset.tema === "oscuro";
    C = { limite: t("--mapa-limite"), rio: t("--mapa-rio"), red: t("--mapa-red"), gas: t("--mapa-gas"), texto: t("--mapa-texto"), fondo: t("--fondo"),
      evento: noche ? "#ff8a4c" : t("--g-historia"), foco: noche ? "#ff6b5e" : t("--g-incendios"),
      arena: noche ? ["#dcc598", "#c9ae7b", "#efe0bd", "#a98f5f"] : ["#b08c4c", "#9a7434", "#c9a866", "#7a5a21"] };
    Object.assign(C, noche ? { faroNegro: "#14323b", faroBlanco: "#f3ecd8", faroLinea: "#d9d2bd", faroLuz: "#ffe7a3" } : { faroNegro: "#1d2b30", faroBlanco: "#ffffff", faroLinea: "#1d2b30", faroLuz: "#e4edee" });
    if (mar) mar.colores({ orilla: t("--m-orilla"), baja: t("--m-baja"), honda: t("--m-honda"), espuma: t("--m-espuma"), arena: t("--m-arena"), mojada: t("--m-mojada"),
      velo: noche ? "#b9a67c" : "#d3b57c", granoClaro: noche ? "#efe0bd" : "#c39a55", granoOscuro: noche ? "#b79a63" : "#80602a" }, noche);
  }

  // ---------- Medidas ----------
  const LAT0 = -38.2, K = Math.cos(LAT0 * Math.PI / 180);
  let D = null, limites = null, ancho = 0, alto = 0, escala = 1, ox = 0, oy = 0, costaPx = [], bordePx = [], chico = false;
  const px = (p) => [ox + (p[0] * K - limites.x0) * escala, oy + (-p[1] - limites.y0) * escala];
  function preparar(datos) {
    const pts = datos.limite.flat(), xs = pts.map((p) => p[0] * K), ys = pts.map((p) => -p[1]);
    limites = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    // Cada punto recibe un momento propio dentro de su año, para que aparezcan de a uno y no en bloque.
    const con = (x) => ({ ...x, t: ANIOS[0] + ((x.a - A0 + azar()) / (A1 - A0 + 1)) * (ANIOS[1] - ANIOS[0]) });
    // La costa sale del mismo límite que se dibuja, así el mar termina justo en esa línea: es el tramo entre los dos
    // extremos de datos.costa que mira al sur.
    const L = datos.limite[0], donde = (p) => L.findIndex((q) => q[0] === p[0] && q[1] === p[1]);
    const i = donde(datos.costa[0]), j = donde(datos.costa[datos.costa.length - 1]);
    let orilla = datos.costa;
    if (i >= 0 && j >= 0) {
      const uno = i < j ? L.slice(i, j + 1) : L.slice(j, i + 1).reverse(), otro = i < j ? [...L.slice(j), ...L.slice(0, i + 1)].reverse() : [...L.slice(i), ...L.slice(0, j + 1)];
      const sur = (t) => t.reduce((m, p) => m + p[1], 0) / t.length;
      orilla = sur(uno) < sur(otro) ? uno : otro;
    }
    D = { ...datos, orilla, focos: datos.focos.map(con), eventos: datos.eventos.map(con) };
  }
  function costa(x) {                             // altura de la costa para cualquier x; fuera del partido sigue su pendiente
    const c = costaPx, u = c.length - 1;
    const orilla = (d) => 5 * Math.sin(d * 0.011) + 3 * (Math.sin(d * 0.029 + 1) - Math.sin(1));    // arranca pegada al límite
    if (x <= c[0][0]) return c[0][1] + (x - c[0][0]) * pendiente + orilla(c[0][0] - x);
    if (x >= c[u][0]) return c[u][1] + (x - c[u][0]) * pendiente + orilla(x - c[u][0]);
    let i = 1; while (c[i][0] < x) i++;
    const [x1, y1] = c[i - 1], [x2, y2] = c[i];
    return y1 + (y2 - y1) * (x - x1) / ((x2 - x1) || 1);
  }
  // Ancho de la playa en píxeles, según la medición de docs/datos/playa_ancho.json (DATOS.md, sección 45). A la escala del
  // partido una playa de 100 metros no llega a un píxel: el ancho se exagera, siempre por el mismo factor, y se promedia
  // a lo largo de unos 5 km. En el canal del puerto no hay playa. Fuera del tramo medido va el ancho mediano, como dibujo.
  const AGRANDA = 20;
  let playaMedia = 0;
  function anchoPlaya(x) {
    const Y = D.playa;
    if (!Y) return 0;
    const lon = ((x - ox) / escala + limites.x0) / K, [c1, c2] = Y.canal, v = Y.ancho, km = escala / 111;       // km: px por kilómetro
    if (lon > c1 && lon < c2) return 0;
    const lado = v.filter((p) => (p[0] < c1) === (lon <= c1)), S = 2.5 / 87;                                    // 2,5 km en grados de longitud
    const fuera = Math.max(0, v[0][0] - lon, lon - v[v.length - 1][0]) / (2 * S);
    let m = 0, t = 0;
    for (const [l, w] of lado) { const g = Math.exp(-(((l - lon) / S) ** 2) / 2); m += g * w; t += g; }
    const medido = t > 1e-6 ? m / t : playaMedia, f = Math.min(1, fuera);
    return (medido + (playaMedia - medido) * f) / 1000 * km * AGRANDA;
  }
  function medirMar() {
    // Para las olas, la costa se promedia un poco: así no copian cada saliente.
    const lisa = (x) => { let m = 0; for (let k = -4; k <= 4; k++) m += costa(x + k * 8); return m / 9; };
    if (mar) mar.medir(ancho, alto, lisa, pendiente, chico ? 0.62 : Math.max(0.9, Math.min(1.25, alto / 800)), chico, [ox, ox + escala * (limites.x1 - limites.x0)], bordePx);
  }
  function medir() {
    ancho = escena.clientWidth; alto = escena.clientHeight;
    chico = !window.matchMedia("(min-width: 1100px)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cMapa.width = Math.round(ancho * dpr); cMapa.height = Math.round(alto * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = limites.x1 - limites.x0, h = limites.y1 - limites.y0;
    if (chico) {
      escala = Math.min(alto * 0.80 / h, ancho * 0.62 / w);
      ox = ancho - escala * w - Math.max(ancho * 0.13, 76); oy = 10;       // a la derecha queda lugar para los nombres de la costa
    } else {
      // El partido queda entre el texto y el margen derecho; la playa cruza toda la pantalla.
      const margen = document.querySelector(".margen-tapa").getBoundingClientRect().left - escena.getBoundingClientRect().left;
      escala = Math.min(alto * 0.63 / h, ancho * 0.33 / w);
      const corre = Math.max(escala * w - 128, escala * w * (escala * w < 300 ? 0.9 : 0.7));   // dónde va la lectura, sin tapar nombres
      lectura.dataset.x = corre;
      ox = margen - 14 - Math.max(escala * w, corre + 128); oy = Math.max(18, alto * 0.05);
    }
    // Borde del agua: la línea del límite tal cual, sin volver atrás. Donde la boca del Quequén retrocede queda un escalón.
    const c = D.orilla.map(px), exacta = [c[0]];
    for (let i = 1; i < c.length; i++) {
      const fin = exacta[exacta.length - 1], p = c[i], q = c[i - 1];
      if (p[0] <= fin[0]) continue;
      if (q !== fin && q[0] < fin[0]) exacta.push([fin[0] + 0.01, q[1] + (p[1] - q[1]) * (fin[0] - q[0]) / (p[0] - q[0])]);
      exacta.push(p);
    }
    // Para las olas, la misma línea sin ese salto casi vertical.
    costaPx = [exacta[0]];
    for (const p of exacta.slice(1)) if (p[0] - costaPx[costaPx.length - 1][0] > 2) costaPx.push(p);
    const a = costaPx[0], b = costaPx[costaPx.length - 1];
    pendiente = (b[1] - a[1]) / (b[0] - a[0]);
    bordePx = [];
    for (let x = 0; x < a[0]; x += 5) bordePx.push([x, costa(x)]);
    exacta.forEach((p, i) => {                       // cada 3 px, para que el ancho de la playa cambie de a poco
      const q = exacta[i - 1], n = q ? Math.ceil((p[0] - q[0]) / 3) : 1;
      for (let j = 1; j < n; j++) bordePx.push([q[0] + (p[0] - q[0]) * j / n, q[1] + (p[1] - q[1]) * j / n]);
      bordePx.push(p);
    });
    for (let x = b[0] + 5; x < ancho + 10; x += 5) bordePx.push([x, costa(x)]);
    if (D.playa) for (const lon of D.playa.canal) {  // el canal corta la playa a plomo, como las escolleras
      const x = ox + (lon * K - limites.x0) * escala;
      for (const z of [x - 0.02, x + 0.02]) {
        const i = bordePx.findIndex((p) => p[0] > z);
        if (i > 0) { const [x1, y1] = bordePx[i - 1], [x2, y2] = bordePx[i]; bordePx.splice(i, 0, [z, y1 + (y2 - y1) * (z - x1) / ((x2 - x1) || 1)]); }
      }
    }
    bordePx = bordePx.map(([x, y]) => [x, y, anchoPlaya(x)]);
    medirMar();
    tapa.classList.remove("tapa-baja");
    if (!chico) {
      // Si la frase del margen llega hasta la costa, se retira el detalle. La línea que la acompaña mide lo mismo que el texto.
      const guia = document.querySelector(".margen-tapa .margen-fijo"), caja = escena.getBoundingClientRect();
      const sobra = () => { const b = guia.getBoundingClientRect(); return Math.min(costa(b.left - caja.left), costa(b.right - caja.left)) - (b.bottom - caja.top); };
      if (sobra() < 40) tapa.classList.add("tapa-baja");
      tapa.style.setProperty("--alto-guia", `${Math.round(guia.getBoundingClientRect().height)}px`);
      lectura.style.left = `${ox + Number(lectura.dataset.x)}px`; lectura.style.top = `${oy + 4}px`;
    } else { lectura.style.left = lectura.style.top = ""; }
    medirFaro(); medirPuerto(); ubicarNombres();
  }

  // ---------- Faro Quequén ----------
  // El pie va en su punto real, dentro de Quequén y a unos 800 metros del mar (corrección del Observatorio, 01/01/2027; DATOS.md,
  // sección 46). La torre se dibuja en el mismo lienzo que el mapa: así los eventos quedan siempre por encima. Las medidas son
  // partes del alto y salen de la torre de verdad: negra arriba, una banda blanca ancha y negra hasta el pie.
  let torre = null;
  function medirFaro() {
    const [x, y] = px(D.faro), h = chico ? (ancho < 700 ? 46 : 58) : Math.max(72, Math.min(104, alto * 0.125));
    torre = { x, y, h, caja: [x - h * 0.094, y - h * 1.03, x + h * 0.094, y] };
    const luz = $("faro").style;
    luz.left = `${x}px`; luz.top = `${y - h * 0.945}px`; luz.setProperty("--largo", `${Math.round(h * 3.4)}px`);
  }
  function dibujarFaro(a) {
    if (!torre || !a) return;
    const { x, y, h } = torre, X = (u) => x + u * h, Y = (v) => y - v * h;
    const forma = (pts, relleno) => {             // pts: medio ancho y altura, de abajo hacia arriba; del otro lado va en espejo
      ctx.beginPath();
      pts.forEach(([u, v], i) => (i ? ctx.lineTo(X(-u), Y(v)) : ctx.moveTo(X(-u), Y(v))));
      [...pts].reverse().forEach(([u, v]) => ctx.lineTo(X(u), Y(v)));
      ctx.closePath(); ctx.fillStyle = relleno; ctx.fill(); ctx.stroke();
    };
    const baranda = (u, v0, v1) => { ctx.beginPath(); ctx.moveTo(X(-u), Y(v0)); ctx.lineTo(X(-u), Y(v1)); ctx.lineTo(X(u), Y(v1)); ctx.lineTo(X(u), Y(v0)); ctx.stroke(); };
    ctx.globalAlpha = a; ctx.strokeStyle = C.faroLinea; ctx.lineWidth = h < 70 ? 0.8 : 1.1;
    forma([[0.094, 0], [0.072, 0.32]], C.faroNegro);
    forma([[0.072, 0.32], [0.056, 0.665]], C.faroBlanco);
    forma([[0.056, 0.665], [0.052, 0.79], [0.083, 0.835], [0.083, 0.85], [0.058, 0.855], [0.058, 0.875], [0.078, 0.905], [0.078, 0.918]], C.faroNegro);
    forma([[0.042, 0.918], [0.042, 0.968]], C.faroLuz);
    forma([[0.053, 0.968], [0.03, 0.995], [0.008, 1.005], [0.006, 1.025]], C.faroNegro);
    ctx.lineWidth *= 0.7;
    baranda(0.083, 0.85, 0.882); baranda(0.078, 0.918, 0.948);
  }

  // ---------- Escolleras y balizas del puerto (DATOS.md, sección 46) ----------
  // A la escala del partido la Escollera Sur mide unos 3 a 5 píxeles: las dos se agrandan por el mismo factor desde la boca
  // del puerto, que queda en su lugar. Cuanto más se agrandan, más se va la punta al este del
  // faro, y en el mapa real están a la par: 4 veces es lo mínimo para que las dos luces se distingan. Las luces van en las puntas; el color y el ritmo, en css/portada.css.
  const AGRANDA_PUERTO = 4;
  let muros = [], puntas = [];
  function medirPuerto() {
    const E = D.escolleras || [];
    if (!E.length) return;
    const raices = E.map((e) => e.c[0]), boca = px([0, 1].map((k) => raices.reduce((m, c) => m + c[k], 0) / raices.length));
    const arriba = costa(boca[0]) - boca[1];        // la línea del límite está simplificada: la boca se apoya en la costa dibujada
    muros = E.map((e) => e.c.map(px).map(([x, y]) => [boca[0] + (x - boca[0]) * AGRANDA_PUERTO, boca[1] + arriba + (y - boca[1]) * AGRANDA_PUERTO]));
    puntas = muros.map((m) => m[m.length - 1]);
    const caja = $("balizas");
    if (!caja.firstChild) caja.innerHTML = E.map((e) => `<span class="baliza baliza-${e.n.toLowerCase()}"><i class="reflejo"></i><i class="brillo"></i><b></b></span>`).join("");
    puntas.forEach(([x, y], i) => { caja.children[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; });
  }

  // ---------- Nombres de las localidades ----------
  // Pedido del Observatorio, 01/01/2027: las nueve, con su nombre a la vista y sin superponerse. El punto va siempre en su lugar;
  // el nombre busca sitio alrededor y, si no entra al lado, se corre y una línea fina lo une con su punto.
  const LUGAR = Math.PI / 8, LEJOS = [7, 10, 13, 17, 21, 25, 29, 34, 40, 47, 55, 65, 78];
  let nombres = [];
  const pisa = (a, b, m) => a[0] - m < b[2] && a[2] + m > b[0] && a[1] - m < b[3] && a[3] + m > b[1];     // cajas [x1, y1, x2, y2]
  function cruza(p, q, r, s) {                      // ¿se cortan los segmentos pq y rs?
    const g = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return g(p, q, r) * g(p, q, s) < 0 && g(r, s, p) * g(r, s, q) < 0;
  }
  const atraviesa = (p, q, c, m = 0) => {           // ¿la línea pq pasa por la caja c?
    const [x1, y1, x2, y2] = [c[0] - m, c[1] - m, c[2] + m, c[3] + m], dentro = (a) => a[0] > x1 && a[0] < x2 && a[1] > y1 && a[1] < y2;
    return dentro(p) || dentro(q) || cruza(p, q, [x1, y1], [x2, y2]) || cruza(p, q, [x1, y2], [x2, y1]);
  };
  function renglones(el, base) {                    // las cajas de los renglones de un texto, no las del bloque entero
    const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange(), cajas = [];
    while (t.nextNode()) { r.selectNodeContents(t.currentNode); for (const b of r.getClientRects()) if (b.width > 1) cajas.push([b.left - base.left, b.top - base.top, b.right - base.left, b.bottom - base.top]); }
    return cajas;
  }
  // Ningún nombre va sobre el agua (corrección del Observatorio, 01/01/2027): la caja entera queda del lado de tierra de la costa.
  function enTierra(b) {
    for (let x = b[0] - 3; x < b[2] + 6; x += 4) if (b[3] + 1 > costa(Math.min(x, b[2] + 3))) return false;
    return true;
  }
  // En una pantalla chica, un punto a 300 metros del mar se dibuja mitad sobre el agua: se corre lo justo para que su borde
  // quede apoyado en la costa (menos de 4 píxeles).
  function apoyado([x, y]) {
    const r = (chico ? 2.1 : 3) + 1.4;
    let toca = -Infinity;
    for (let g = 0; g < 12; g++) { const c = Math.cos(g * Math.PI / 6), s = Math.sin(g * Math.PI / 6); toca = Math.max(toca, y + r * s - costa(x + r * c)); }
    return [x, y - Math.max(0, Math.min(4, toca))];
  }
  function ubicarNombres() {
    const caja = $("localidades"), base = escena.getBoundingClientRect();
    if (!caja.firstChild) caja.innerHTML = D.localidades.map((l) => `<li>${l.n}</li>`).join("");
    // Los contadores se miden con su número final, que es más ancho que el del arranque.
    elAnio.textContent = A1; elEventos.textContent = D.eventos.length; elFocos.textContent = D.focos.length;
    const puntos = D.localidades.map((l) => apoyado(px(l.c)));
    const fijos = [...renglones(lectura, base)];
    const luces = puntas.map(([x, y]) => [x - 5, y - 9, x + 5, y + (chico ? 16 : 26)]);
    if (!chico) {
      for (const el of [titulo.querySelector(".letras"), document.querySelector(".bajada"), document.querySelector(".aviso-legal"), document.querySelector(".margen-tapa .margen-fijo")]) fijos.push(...renglones(el, base));
      for (const el of document.querySelectorAll(".audio-presentacion, #viento, #oir-mar")) { const b = el.getBoundingClientRect(); fijos.push([b.left - base.left, b.top - base.top, b.right - base.left, b.bottom - base.top]); }
    }
    const fuste = [torre.x - torre.h * 0.06, torre.caja[1], torre.x + torre.h * 0.06, torre.y];      // para las líneas guía
    const borde = D.limite.flat().map(px), rio = D.rios.filter((r) => r.p).flatMap((r) => r.c.map(px)), sucesos = D.eventos.map((e) => px(e.c));
    const paredes = muros.flatMap((m) => m.slice(1).map((p, i) => [m[i], p]));
    const dentro = (c, l) => l.reduce((n, p) => n + (p[0] > c[0] && p[0] < c[2] && p[1] > c[1] && p[1] < c[3]), 0);
    const hasta = (b, o) => Math.hypot(Math.max(b[0] - o[0], 0, o[0] - b[2]), Math.max(b[1] - o[1], 0, o[1] - b[3]));
    const fichas = puntos.map((p, i) => {
      const el = caja.children[i], w = el.offsetWidth, h = el.offsetHeight, opciones = [];
      for (const d of LEJOS) for (let k = 0; k < 22; k++) {     // 16 rumbos y, hacia arriba, seis corridos a los costados
        const c = k < 16 ? Math.cos(k * LUGAR) : 0, s = k < 16 ? Math.sin(k * LUGAR) : -1, q = [p[0] + d * c, p[1] + d * s];
        const libre = c > 0.3 ? q[0] : c < -0.3 ? q[0] - w : q[0] - w * (k < 16 ? 0.5 : [0.62, 0.74, 0.86, 0.38, 0.26, 0.14][k - 16]), x = Math.max(6, Math.min(ancho - 6 - w, libre));       // sin salirse de la pantalla
        const y = s > 0.5 ? q[1] - 2 : s < -0.5 ? q[1] - h + 2 : q[1] - h / 2, b = [x, y, x + w, y + h];
        if (b[1] < 2 || b[3] > alto - 4 || pisa(b, [p[0] - 3, p[1] - 3, p[0] + 3, p[1] + 3], 1)) continue;
        if (!enTierra(b) || pisa(b, torre.caja, 3) || fijos.some((f) => pisa(b, f, 4)) || luces.some((f) => pisa(b, f, 1)) || puntos.some((o) => pisa(b, [o[0] - 3, o[1] - 3, o[0] + 3, o[1] + 3], 1)) || paredes.some(([u, v]) => atraviesa(u, v, b, 2))) continue;
        // La línea guía sale del punto y llega al borde del nombre: al lugar más cercano o, si algo la corta, al medio.
        const llega = Math.max(b[1] + 2, Math.min(b[3] - 2, p[1])), fines = [Math.max(b[0], Math.min(b[2], p[0])), x + w / 2].map((u) => [u, llega]);
        const limpia = (fin) => !atraviesa(p, fin, fuste) && !fijos.some((f) => atraviesa(p, fin, f, 2)) && !luces.some((f) => atraviesa(p, fin, [f[0] + 2, f[1] + 3, f[2] - 2, f[3]]))
          && !puntos.some((o, j) => j !== i && Math.hypot(o[0] - p[0], o[1] - p[1]) > 9 && atraviesa(p, fin, [o[0] - 3, o[1] - 3, o[0] + 3, o[1] + 3], 1)) && !paredes.some(([u, v]) => cruza(p, fin, u, v));
        let guia = null;
        if (d > 8) { const fin = fines.find(limpia); if (!fin) continue; guia = [p, fin]; }
        // Pegado al punto de otra localidad se leería como el nombre de esa.
        const ajeno = puntos.some((o, j) => { const r = j === i ? 99 : hasta(b, o); return r < 9 && r < hasta(b, p); });
        opciones.push({ i, b, guia, costo: (ajeno ? 20 : 0) + d * 0.1 + (guia ? 1 : 0) + (c > 0.9 ? 0 : c < -0.9 ? 0.3 : 0.7) + Math.min(3, dentro(b, borde) * 0.5) + Math.min(1, dentro(b, rio) * 0.2) + Math.min(4, dentro(b, sucesos) * 0.5) });
      }
      return { i, opciones: opciones.sort((a, b) => a.costo - b.costo).slice(0, 140) };
    });
    const choca = (a, b) => pisa(a.b, b.b, 2) || (a.guia && atraviesa(...a.guia, b.b, 2)) || (b.guia && atraviesa(...b.guia, a.b, 2)) || (a.guia && b.guia && cruza(...a.guia, ...b.guia));
    // Entre vecinas, el nombre respeta de qué lado queda cada una: Quequén al este y al norte de Necochea, Costa Bonita al este de las dos.
    function desorden(a, b) {
      const [p, q] = [puntos[a.i], puntos[b.i]], dx = q[0] - p[0], dy = q[1] - p[1];
      if (Math.hypot(dx, dy) > 60) return 0;
      const ex = (b.b[0] + b.b[2] - a.b[0] - a.b[2]) / 2, ey = (b.b[1] + b.b[3] - a.b[1] - a.b[3]) / 2;
      return (Math.abs(dx) > 1 && ex * Math.sign(dx) < 0 ? 5 : 0) + (Math.abs(dy) > Math.abs(dx) * 0.25 && ey * Math.sign(dy) < 0 ? 5 : 0)
        + (Math.hypot(dx, dy) < 14 && ey * dx > 0 ? 6 : 0);      // casi pegadas, como Necochea y Quequén: la del este, arriba
    }
    // Se busca la combinación más barata en la que ningún nombre ni línea toca a otro: se parte de 60 órdenes distintos y en cada
    // uno cada nombre se va mudando al lugar que mejor le queda, hasta que nadie gana con moverse. Cada par se compara una sola vez.
    const todas = fichas.flatMap((f) => f.opciones), N = todas.length, pares = new Float32Array(N * N).fill(-1);
    todas.forEach((o, k) => { o.k = k; });
    const juntos = (a, b) => { const k = a.k < b.k ? a.k * N + b.k : b.k * N + a.k; if (pares[k] < 0) pares[k] = choca(a, b) ? 1000 : desorden(a, b) + (pisa([a.b[0] - 12, a.b[1] + 4, a.b[2] + 12, a.b[3] - 4], b.b, 0) ? 5 : 0); return pares[k]; };      // dos nombres seguidos en un renglón se leen como uno
    let mejor = [], total = Infinity, semilla = 7;
    const suerte = (n) => (semilla = (semilla * 16807) % 2147483647) % n;
    for (let vez = 0; vez < 60; vez++) {
      const orden = fichas.filter((f) => f.opciones.length).map((f) => [f, vez ? suerte(1000) : f.opciones.length]).sort((a, b) => a[1] - b[1]).map((f) => f[0]), puestos = [];
      for (let vuelta = 0, cambio = true; cambio && vuelta < 12; vuelta++) {
        cambio = false;
        for (const f of orden) {
          let gana = null, menos = Infinity;
          for (const o of f.opciones) {
            if (o.costo >= menos) break;
            let c = o.costo;
            for (const x of puestos) if (x && x.i !== f.i) { c += juntos(x, o); if (c >= menos) break; }
            if (c < menos) { menos = c; gana = o; }
          }
          if (gana !== puestos[f.i]) { puestos[f.i] = gana; cambio = true; }
        }
      }
      let suma = 0;
      puestos.forEach((x, i) => { if (x) { suma += x.costo; for (let j = 0; j < i; j++) if (puestos[j]) suma += juntos(puestos[j], x); } });
      if (suma < total) { total = suma; mejor = puestos; }
    }
    nombres = puntos.map((p, i) => ({ p, el: caja.children[i], ...(mejor[i] || {}) }));
    for (const n of nombres) { n.el.hidden = !n.b; if (n.b) { n.el.style.left = `${n.b[0].toFixed(1)}px`; n.el.style.top = `${n.b[1].toFixed(1)}px`; } }
  }

  // ---------- Mapa ----------
  const A0 = 1980, A1 = 2026, ANIOS = [1700, 6200], FIN = 7600;
  // Entrada de los nombres: las cuatro de la costa a la vez y después las demás de a una. Terminan a los 5 segundos.
  const entrada = (l, i) => { const t = l.j ? 300 : 1200 + 800 * (i - D.localidades.filter((o) => o.j).length); return [t, t + 600]; };
  const elAnio = $("anio"), elEventos = $("n-eventos"), elFocos = $("n-focos");
  function camino(l, fraccion) {
    const n = Math.max(2, Math.ceil(l.length * fraccion));
    ctx.beginPath();
    for (let i = 0; i < Math.min(n, l.length); i++) { const [x, y] = px(l[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
  }
  function dibujarMapa(ms) {
    ctx.clearRect(0, 0, ancho, alto);
    ctx.lineJoin = ctx.lineCap = "round";
    const tramo = (a, b) => suave(lerp01(ms, a, b));
    const fe = tramo(1200, 3000), fg = tramo(1500, 3200), fr = tramo(500, 2200), fl = tramo(0, 1500), fb = tramo(300, 1100);
    if (fe) { ctx.strokeStyle = C.red; ctx.lineWidth = 0.7; ctx.globalAlpha = 0.45 * fe; ctx.setLineDash([1.5, 3]); D.electricidad.forEach((l) => camino(l, fe)); }
    if (fg) { ctx.strokeStyle = C.gas; ctx.lineWidth = 1; ctx.globalAlpha = 0.7 * fg; ctx.setLineDash([6, 4]); D.gas.forEach((l) => camino(l, fg)); }
    ctx.setLineDash([]);
    if (fr) { ctx.strokeStyle = C.rio; D.rios.forEach((r) => { ctx.globalAlpha = (r.p ? 0.95 : 0.55) * fr; ctx.lineWidth = r.p ? 2 : 0.9; camino(r.c, fr); }); }
    ctx.globalAlpha = 1; ctx.strokeStyle = C.limite; ctx.lineWidth = chico ? 1.4 : 1.8;
    D.limite.forEach((l) => camino(l, fl));

    let nf = 0, ne = 0;
    ctx.fillStyle = C.foco;
    for (const f of D.focos) {
      const a = lerp01(ms, f.t, f.t + 500); if (a <= 0) continue;
      nf++; const [x, y] = px(f.c); ctx.globalAlpha = 0.62 * a; ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
    }
    dibujarFaro(tramo(900, 2000));                  // por encima de los focos, por debajo de los eventos
    for (const e of D.eventos) {
      const a = lerp01(ms, e.t, e.t + 600); if (a <= 0) continue;
      ne++; const [x, y] = px(e.c), onda = lerp01(ms, e.t, e.t + 1300);
      if (onda < 1) { ctx.globalAlpha = 0.5 * (1 - onda); ctx.strokeStyle = C.evento; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, 3 + 14 * onda, 0, 7); ctx.stroke(); }
      ctx.globalAlpha = a; ctx.fillStyle = C.evento; ctx.beginPath(); ctx.arc(x, y, chico ? 2.6 : 3.4, 0, 7); ctx.fill();
    }
    if (fb && muros.length) {                       // las escolleras; sus luces son elementos de la página
      ctx.globalAlpha = fb; ctx.strokeStyle = C.limite; ctx.lineWidth = chico ? 2.2 : 3;
      for (const m of muros) { ctx.beginPath(); m.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
      $("balizas").style.opacity = fb;
    }
    nombres.forEach((n, i) => {
      const a = tramo(...entrada(D.localidades[i], i));
      n.el.style.opacity = a; if (!a) return;
      ctx.globalAlpha = a;
      if (n.guia) { ctx.strokeStyle = C.texto; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(...n.guia[0]); ctx.lineTo(...n.guia[1]); ctx.stroke(); }
      // Anillo y centro: no se confunde con un evento (círculo lleno) ni con un foco de calor (cuadrado).
      ctx.fillStyle = C.fondo; ctx.strokeStyle = C.limite; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(n.p[0], n.p[1], chico ? 2.1 : 3, 0, 7); ctx.fill(); ctx.stroke();
    });
    ctx.globalAlpha = 1;
    const fa = lerp01(ms, ANIOS[0], ANIOS[1]);
    elAnio.textContent = fa > 0 ? Math.min(A1, Math.floor(A0 + (A1 - A0 + 1) * fa)) : A0;
    elEventos.textContent = ne; elFocos.textContent = nf;
  }

  // ---------- Arena del título: el viento la trae de la playa en ráfagas, forma las letras y después les saca granos ----------
  // Granos finos que se mueven juntos, como un velo a ras del suelo, y no puntos iguales en arcos (pedidos del Observatorio,
  // 10/12/2026: "la arena que forman las palabras es muy cursi"; 31/12/2026: "la arena debe volar más, ser más realista").
  let granos = [], filos = [], volados = [], finArena = Infinity;
  const BORDE = 30, FRENO = 0.22;
  // Camino de un grano que arranca o se posa: despacio pegado al suelo, después a la velocidad del viento.
  const tranco = (seg) => seg - FRENO * (1 - Math.exp(-seg / FRENO));
  // Vaivén compartido por los granos vecinos: así viajan en hilos y no cada uno por su lado.
  const vaiven = (x, y, seg) => Math.sin(x * 0.011 + y * 0.021 + seg * 2.3) + 0.55 * Math.sin(x * 0.029 - y * 0.034 + seg * 3.7 + 1) + 0.3 * Math.sin(x * 0.07 + seg * 6.1);
  function prepararArena(soloFilos = false) {
    const letras = titulo.querySelector(".letras"), base = titulo.getBoundingClientRect(), cs = getComputedStyle(titulo);
    const w = Math.ceil(Math.min(base.width + 420, ancho - base.left + BORDE)), h = Math.ceil(base.height + 130), dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cArena.style.width = `${w}px`; cArena.style.height = `${h}px`;
    cArena.width = Math.round(w * dpr); cArena.height = Math.round(h * dpr); xArena.setTransform(dpr, 0, 0, dpr, 0, 0);
    const off = document.createElement("canvas"); off.width = w; off.height = h;
    const o = off.getContext("2d", { willReadFrequently: true });
    o.font = `700 ${cs.fontSize} ${cs.fontFamily}`; o.textBaseline = "alphabetic";
    const asc = o.measureText("O").fontBoundingBoxAscent, desc = o.measureText("O").fontBoundingBoxDescent;
    // Cada letra se dibuja en el lugar exacto donde la puso el navegador.
    const recorrer = (nodo) => nodo.childNodes.forEach((hijo) => {
      if (hijo.nodeType !== 3) { recorrer(hijo); return; }
      for (let i = 0; i < hijo.length; i++) {
        if (!hijo.data[i].trim()) continue;
        const r = document.createRange(); r.setStart(hijo, i); r.setEnd(hijo, i + 1);
        const b = r.getBoundingClientRect();
        o.fillText(hijo.data[i].toUpperCase(), b.left - base.left + BORDE, b.top + (b.height - asc - desc) / 2 + asc - base.top + BORDE);
      }
    });
    recorrer(letras);
    const datos = o.getImageData(0, 0, w, h).data, cuerpo = parseFloat(cs.fontSize), paso = Math.max(1.3, cuerpo / (chico ? 32 : 52));
    const lleno = (x, y) => datos[(Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 4 + 3] >= 128;
    granos = []; filos = []; volados = [];
    velArena = (chico ? 520 : 880) * (0.75 + 0.4 * VIENTO.fuerza);
    const largo = Math.max(1, base.width);
    for (let y = 0; y < h; y += paso) for (let x = 0; x < w; x += paso) {
      if (!lleno(x, y)) continue;
      // De los bordes que miran al viento salen los granos que se vuelan después.
      if (!lleno(x - aire.x * 3, y) || !lleno(x, y - 3)) filos.push([x, y]);
      if (soloFilos) continue;
      // Llegan en tres ráfagas: cada mancha del título se llena con una, y el frente avanza con el viento.
      const mancha = 0.5 + 0.28 * Math.sin(x * 0.021 + y * 0.05) + 0.22 * Math.sin(x * 0.047 - y * 0.031 + 2), tanda = Math.min(2, Math.floor(mancha * 2.2 + azar() * 0.9));
      const avance = (aire.x < 0 ? largo + BORDE - x : x - BORDE) / largo;
      const grano = { x: x + (azar() - 0.5) * paso, y: y + (azar() - 0.5) * paso, llega: 420 + tanda * 460 + avance * 380 + azar() * azar() * 420,
        vel: 0.7 + azar() * 0.6, sube: azar(), color: Math.floor(azar() * 4), tam: 0.6 + azar() * azar() * azar() * 1.5, alfa: 0.4 + azar() * 0.6, pasa: false };
      granos.push(grano);
      // Uno de cada cuatro no se queda: sigue de largo.
      if (azar() < 0.27) granos.push({ ...grano, y: y + (azar() - 0.4) * cuerpo * 0.9, llega: grano.llega + (azar() - 0.5) * 300, vel: 0.9 + azar() * 0.6, pasa: true, alfa: 0.3 + azar() * 0.4 });
    }
    ultimaArena = granos.reduce((m, g) => (g.pasa ? m : Math.max(m, g.llega)), 0);
  }
  let velArena = 800, ultimaArena = 0;
  function dibujarArena(ms) {
    xArena.clearRect(0, 0, cArena.width, cArena.height);
    const W = cArena.clientWidth, H = cArena.clientHeight, borde = (x, y) => Math.max(0, Math.min(1, (W - x) / 160, (H - y) / 80));   // se funde antes del filo del lienzo
    const seg = ms / 1000, cae = aire.y * 0.42;                 // sobre el título corre más acostada que en la playa
    if (granos.length) {
      const queda = 1 - lerp01(ms, finArena, finArena + 700);
      if (queda <= 0) granos = [];
      for (const g of granos) {
        const falta = (g.llega - ms) / 1000;
        if (falta > 0.9 || (g.pasa && falta < -0.7)) continue;
        const v = velArena * g.vel, d = falta > 0 ? (g.pasa ? falta : tranco(falta)) * v : g.pasa ? falta * v : 0;
        let x = g.x - aire.x * d, y = g.y - cae * d;
        if (d) {
          const suelta = Math.min(1, Math.abs(d) / 90);
          y += suelta * (11 * vaiven(x, y, seg) - 5 * g.sube * Math.abs(Math.sin(d * 0.03 + g.sube * 9)));
          x += suelta * 6 * vaiven(y * 2, x, seg);
        }
        xArena.globalAlpha = g.alfa * queda * borde(x, y) * (falta > 0 ? Math.min(1, (0.9 - falta) * 4) : g.pasa ? 1 + falta / 0.7 : 1);
        xArena.fillStyle = C.arena[g.color];
        const estira = Math.min(1.5, Math.abs(d) / 120);            // los que van rápido se ven como un trazo corto
        xArena.fillRect(x, y, g.tam + estira, g.tam);
      }
      if (ms > ultimaArena && finArena === Infinity) { finArena = ms; tapa.classList.add("titulo-listo"); }
    }
    if (!volados.length) return;
    volados = volados.filter((g) => ms - g.sale < g.dura);
    for (const g of volados) {
      const t = (ms - g.sale) / 1000, e = (ms - g.sale) / g.dura, d = tranco(t) * velArena * g.vel, suelta = Math.min(1, d / 90);
      let x = g.x + aire.x * d, y = g.y + cae * d;
      y += suelta * (11 * vaiven(x, y, seg) - vaiven(g.x, g.y, seg) * 2 - 7 * g.sube);
      xArena.globalAlpha = g.alfa * borde(x, y) * Math.min(1, e * 8) * (1 - e);
      xArena.fillStyle = C.arena[g.color];
      xArena.fillRect(x, y, g.tam + Math.min(1.5, d / 120), g.tam);
    }
  }
  // Con el título ya armado, las ráfagas fuertes le arrancan un poco de arena. En calma no sale nada.
  function volarDelTitulo(ms, dt) {
    const golpe = aire.rafaga - 0.46;
    if (golpe <= 0 || !filos.length || finArena === Infinity || ms < finArena + 900) return;
    const foco = 0.5 + 0.5 * Math.sin(aire.soplo * 0.0021);     // la ráfaga pega en una parte del título, no en todo
    let n = Math.min(chico ? 14 : 34, golpe * dt * (chico ? 900 : 2600)) + azar();
    while (n-- >= 1 && volados.length < (chico ? 260 : 700)) {
      const [x, y] = filos[Math.floor(azar() * filos.length)];
      if (Math.abs((x - BORDE) / (cArena.clientWidth - 420) - foco) > 0.16 + 0.3 * azar()) continue;
      volados.push({ x, y, sale: ms, dura: 500 + azar() * 900, vel: 0.35 + azar() * 0.5, sube: azar(), color: Math.floor(azar() * 4), tam: 0.7 + azar() * azar() * 0.9, alfa: 0.45 + azar() * 0.45 });
    }
  }

  // ---------- Bucle ----------
  let antes = 0, desde = null, mapaListo = false, aLaVista = true, turno = 0, arenaSucia = false, lentos = 0, vistos = 0;
  function cuidarEquipo(real) {                     // si el equipo no llega a 24 cuadros por segundo, el mar se dibuja más chico
    if (real > 500) return;                         // la pestaña estaba quieta
    vistos++; if (real > 42) lentos++;
    if (vistos < 50) return;
    if (lentos > 30 && mar && mar.aliviar && mar.aliviar()) medirMar();
    vistos = lentos = 0;
  }
  function cuadro(ahora) {
    requestAnimationFrame(cuadro);
    const real = ahora - antes, dt = Math.min(0.1, real / 1000); antes = ahora;
    if (!D || !aLaVista) return;
    if (desde === null) desde = ahora;
    const ms = ahora - desde;
    reloj += dt * (1 + apuro) * aire.mar.ritmo;       // con viento del mar las olas llegan más seguido
    sonidoAlDia();
    if (quieto) return;
    soplar(dt); cuidarEquipo(real);
    turno++;
    if (mar && (!chico || turno % 2 === 0)) mar.dibujar(reloj, suave(lerp01(ms, 0, 1200)), aire);
    if (mar && !mar.quieto) volarDelTitulo(ms, dt);
    if (granos.length || volados.length) { dibujarArena(ms); arenaSucia = true; } else if (arenaSucia) { dibujarArena(ms); arenaSucia = false; }
    if (!mapaListo) { dibujarMapa(ms); if (ms > FIN) mapaListo = true; }
  }
  function todoYa() {                               // cuadro final, sin animación
    dibujarMapa(1e6); mapaListo = true;
    if (mar && quieto) mar.dibujar(CICLO * 1.56, 1, { ...aire, rafaga: 0, mar: { ...aire.mar, lento: CICLO * 1.56 } });
  }
  let medidas = "";
  function rehacer() {
    if (!D) return;
    const m = `${escena.clientWidth}:${escena.clientHeight}`;
    if (m === medidas) return;
    medidas = m;
    medir(); granos = []; volados = []; xArena.clearRect(0, 0, cArena.width, cArena.height); tapa.classList.add("titulo-listo");
    if (finArena === Infinity) finArena = 0;
    if (!quieto && filos.length) prepararArena(true);
    if (mapaListo || quieto) todoYa();
  }

  // ---------- Sonido del mar ----------
  const boton = $("oir-mar");
  let audio = null, sonido = null, general = null, prendido = false, agendada = -1;
  // La rompiente corre a lo largo de la playa: se la oye cuando cae frente al centro de la pantalla.
  const instante = (n) => (n + MarPortada.ROMPE + 0.085) * CICLO;
  function volumen(v, seg) {
    if (!general) return;
    const t = audio.currentTime;
    general.gain.cancelScheduledValues(t); general.gain.setValueAtTime(general.gain.value, t); general.gain.linearRampToValueAtTime(v, t + seg);
  }
  const nivel = () => (!prendido || !aLaVista || document.hidden ? 0 : voz.paused ? 1 : 0.16);
  function sonidoAlDia() {
    if (!prendido || !audio || audio.state !== "running") return;
    const ritmo = aire.mar.ritmo, n = Math.ceil(reloj / CICLO - MarPortada.ROMPE - 0.085), falta = (instante(n) - reloj) / ritmo;   // en segundos de verdad
    if (apuro > 0) {
      if (falta > 2.1 && falta < CICLO / ritmo - 0.5) return;
      apuro = 0;
    }
    if (n > agendada && falta < 3) {
      agendada = n;
      sonido.ola(audio.currentTime + falta - (audio.outputLatency || 0), audio.currentTime, ritmo);
    }
  }
  function prender() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !window.MarPortada) return false;
    if (!audio) {
      audio = new Ctx();
      general = audio.createGain(); general.gain.value = 0; general.connect(audio.destination);
      sonido = MarPortada.crearSonido(audio, general);
      sonido.fondo(audio.currentTime);
    }
    audio.resume();
    prendido = true;
    // Si falta mucho para la próxima ola, el mar se apura un instante: se oye romper a los dos segundos de tocar.
    const falta = (instante(Math.ceil(reloj / CICLO - MarPortada.ROMPE - 0.085)) - reloj) / aire.mar.ritmo;
    if (!quieto && falta > 2.4) apuro = (falta - 2.1) / 0.9;
    volumen(nivel(), 0.8);
    return true;
  }
  function apagar() {
    prendido = false; apuro = 0;
    volumen(0, 0.5);
    setTimeout(() => { if (!prendido && audio) audio.suspend(); }, 700);
  }
  boton.addEventListener("click", () => {
    if (prendido) apagar(); else if (!prender()) { boton.hidden = true; return; }
    boton.setAttribute("aria-pressed", String(prendido));
    boton.querySelector("span").textContent = prendido ? "Silenciar el mar" : "Oír el mar";
  });
  if (!(window.AudioContext || window.webkitAudioContext)) boton.hidden = true;
  const ajustarVolumen = () => { if (prendido) volumen(nivel(), 0.6); };
  voz.addEventListener("play", ajustarVolumen); voz.addEventListener("pause", ajustarVolumen);
  document.addEventListener("visibilitychange", ajustarVolumen);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((e) => { aLaVista = e[e.length - 1].isIntersecting; ajustarVolumen(); }, { threshold: 0.02 }).observe(escena);
  }

  // ---------- Arranque ----------
  if (!quieto) tapa.classList.add("con-arena");
  const letra = document.fonts && document.fonts.load ? Promise.race([Promise.all([document.fonts.load('700 40px "Josefin Sans"'), document.fonts.load("600 12px Inter")]), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
  const playa = fetch("datos/playa_ancho.json").then((r) => r.json()).catch(() => null);      // sin la medición no se dibuja arena
  Promise.all([fetch("datos/portada.json").then((r) => r.json()), playa, letra, Promise.race([vientoListo, new Promise((r) => setTimeout(r, 900))])]).then(([datos, medida]) => {
    hayViento = true;
    if (medida) { const w = medida.ancho.map((p) => p[1]).sort((a, b) => a - b); playaMedia = w[w.length >> 1]; }
    preparar({ ...datos, playa: medida }); leerColores(); medir();
    medidas = `${escena.clientWidth}:${escena.clientHeight}`;
    if (quieto) todoYa(); else { try { prepararArena(); } catch (e) { tapa.classList.add("titulo-listo"); } }
    requestAnimationFrame(() => $("faro").classList.add("a-la-vista"));
    antes = performance.now(); requestAnimationFrame(cuadro);
    window.addEventListener("resize", rehacer);
    if ("ResizeObserver" in window) new ResizeObserver(rehacer).observe(escena);
    window.addEventListener("observatorio:tema-cambio", () => { leerColores(); if (mapaListo) todoYa(); });
  }).catch((e) => { console.warn("No se pudo armar la escena de la portada.", e); tapa.classList.add("titulo-listo"); });
  // Red de seguridad: pase lo que pase, a los 5 segundos el título se lee entero.
  setTimeout(() => tapa.classList.add("titulo-listo"), 5000);
})();
