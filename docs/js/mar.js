/* El mar de la portada: una ola que llega, rompe y se retira, dibujada en la placa de video, y su sonido, hecho en el
 * momento por el navegador (pedido del Observatorio, 31/12/2026: "con movimiento, que se oiga romper una ola de mar").
 * La imagen y el sonido usan el mismo reloj (CICLO, ROMPE), así que la ola se oye cuando se la ve romper.
 * El sonido no es una grabación: es ruido filtrado con Web Audio. Arranca apagado y solo suena si la persona toca el botón. */
(() => {
  "use strict";
  // Una ola cada 9 segundos. ROMPE: fracción del ciclo en que la cresta cae.
  const CICLO = 9, ROMPE = 0.42;

  // ---------- Imagen ----------
  const VS = `
attribute vec2 p;            // x en 0..1 a lo ancho; y: 0 arriba de la costa, 1 borde de abajo
attribute vec3 y;            // en ese x (px): altura de la costa suave, para las olas; exacta, para el borde del agua; y ancho de la playa
uniform vec2 res, tramo;     // tramo: desde y hasta qué distancia de la costa pinta esta parte (px hacia abajo)
varying vec2 q; varying vec3 c;
void main() {
  float x = p.x * res.x;
  float yy = y.x + mix(tramo.x, tramo.y, p.y);
  q = vec2(x, yy); c = y;
  gl_Position = vec4(x / res.x * 2.0 - 1.0, 1.0 - yy / res.y * 2.0, 0.0, 1.0);
}`;
  // Azar suave y viento: lo usan el agua, los velos de arena y los granos sueltos. Las distancias van en px / u.
  // El azar sale de una tabla (tablaAzar) y no de una cuenta: con la cuenta, algunos teléfonos redondeaban distinto el mismo
  // punto según de qué lado se lo mirara, y la ola quedaba cortada a plomo (lo marcó el Observatorio, 1/1/2027).
  const AZAR = `
uniform sampler2D tabla;
float hash(vec2 p) { return texture2D(tabla, (floor(p) + 0.5) / 256.0).r; }
float ruido(vec2 p) {
  vec2 i = floor(p), f = p - i; vec2 w = f * f * (3.0 - 2.0 * f);
  vec4 v = texture2D(tabla, (i + 0.5) / 256.0);      // las cuatro esquinas, de una sola lectura
  return mix(mix(v.r, v.g, w.x), mix(v.b, v.a, w.x), w.y);
}
uniform vec2 aire;                 // hacia dónde sopla, en pantalla (largo 1)
uniform float soplo, rafaga;       // camino que ya hizo el viento y cuánto sopla ahora (0 a 1)
// Las ráfagas son manchones que viajan con el viento: en un lugar vuela arena y al lado no.
float racha(vec2 p) {
  float a = dot(p, aire), b = dot(p, vec2(-aire.y, aire.x));
  float m = 0.62 * ruido(vec2((a - soplo * 0.80) * 0.0050, b * 0.011 + 3.0)) + 0.38 * ruido(vec2((a - soplo) * 0.017, b * 0.034 + 40.0));
  return rafaga * smoothstep(0.53 - 0.30 * rafaga, 0.82 - 0.26 * rafaga, m);
}`;
  // 256 x 256 números al azar, siempre los mismos; cada punto guarda también los de al lado, el de abajo y el de la diagonal.
  function tablaAzar() {
    const N = 256, v = new Uint8Array(N * N), d = new Uint8Array(N * N * 4);
    let z = 20270101;
    for (let i = 0; i < v.length; i++) { z ^= z << 13; z ^= z >>> 17; z ^= z << 5; v[i] = z >>> 24; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const x1 = (x + 1) % N, y1 = (y + 1) % N;
      d.set([v[y * N + x], v[y * N + x1], v[y1 * N + x], v[y1 * N + x1]], (y * N + x) * 4);
    }
    return d;
  }
  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 q; varying vec3 c;
uniform float t, u, inclina, prof, apar;    // t: tiempo en ciclos; u: escala del dibujo
uniform float punto;                        // lado de un punto del lienzo, en las mismas unidades que las distancias
uniform vec3 cOrilla, cBaja, cHonda, cEspuma, cArena, cMojada;
uniform float noche, haciaTierra;    // haciaTierra: 1 si el viento va del mar al campo, -1 al revés
uniform vec3 cVelo;
uniform float lento;                 // camino que ya hizo el mar de fondo, en segundos; con viento del mar corre más rápido
uniform vec4 oveja;                  // cuántas ovejitas (0 a 1), desde qué distancia de la costa, borreguitos fijos y picado
uniform vec4 corre;                  // cuánto se corrieron las ovejitas y hacia dónde van, a lo largo de la costa y mar adentro
${AZAR}
float fbm(vec2 p) { return 0.55 * ruido(p) + 0.3 * ruido(p * 2.1 + 9.0) + 0.15 * ruido(p * 4.3 + 21.0); }
// En qué momento del ciclo pasa la cresta por la distancia d (px mar adentro).
float paso(float d) { return d > 88.0 ? 0.42 - (d - 88.0) / 330.0 : 0.42 + (88.0 - d) / 120.0 * 0.30; }
// Hasta dónde llega la lámina de cada ola (px mar adentro; negativo, playa arriba). La línea del partido es la orilla:
// la ola moja la parte baja de la playa, un tercio como mucho, y vuelve. Nunca pasa la franja de arena
// (el Observatorio, 31/12/2026: "el agua llegar hasta donde generalmente llega, no como si inundara la ciudad").
float lengua(float f, float n, float s, float playa) {
  float a = 0.80 + 0.45 * ruido(vec2(s * 0.013 + n * 7.3, n * 3.1));
  float sube = smoothstep(0.585, 0.74, f), baja = smoothstep(0.77, 1.32, f);
  float llega = 26.0 - 30.0 * a * sube * (1.0 - baja);
  return max(llega, 0.0) + min(llega, 0.0) / 7.5 * min(0.33 * playa, 12.0);
}
// Desde dónde rompe cada ola: un poco antes o después, distinto en cada lugar.
float rompe(float d, float s, float ola) { return smoothstep(112.0, 80.0, d + 26.0 * (ruido(vec2(s * 0.011, ola + 5.0)) - 0.5)); }
#ifdef AGUA
// Ovejitas: crestas cortas que rompen mar adentro, cada una en su lugar y a su tiempo. El mar se reparte en casilleros que
// viajan con el viento; en cada uno nace una, corre, deja su espuma atrás y se deshace, y la siguiente sale en otro punto.
float ovejitas(vec2 p, vec2 caja, float otra, float trama) {
  p -= corre.xy;
  float fila = floor(p.y / caja.y);
  p.x += caja.x * hash(vec2(fila, 31.0 + otra));
  vec2 c = vec2(floor(p.x / caja.x), fila), l = p - (c + 0.5) * caja;
  float vida = lento * 0.375 + 8.0 * hash(c + vec2(otra, 90.0)), n = floor(vida), e = vida - n;
  vec2 m = c + vec2(n * 17.0 + otra, n * 5.0);
  // Con más viento salen en más casilleros, y por manchones: las olas vienen en grupos.
  float grupo = ruido(c * caja * vec2(0.008, 0.013) + vec2(lento * 0.05 + otra, 60.0));
  float hay = smoothstep(0.0, 0.16, oveja.x * (0.60 + 1.3 * grupo) - 0.9 * hash(m));
  l -= (vec2(hash(m + 3.0), hash(m + 11.0)) - 0.5) * caja * vec2(0.34, 0.50);
  float az = hash(m + 23.0), tam = 0.42 + 0.58 * az * az, largo = caja.x * 0.37 * tam * (0.55 + 0.45 * smoothstep(0.0, 0.4, e));
  float a = dot(l, corre.zw) - caja.y * 0.08, b = dot(l, vec2(-corre.w, corre.z)), q2 = (b / largo) * (b / largo);
  a += 1.5 * q2 + 9.0 * (ruido(p * 0.075 + otra) - 0.5) + 3.0 * (trama - 0.5);       // cresta apenas arqueada y despareja
  float cola = caja.y * (0.15 + 0.30 * e) * (0.55 + 0.6 * tam) * (0.75 + 0.5 * oveja.x) * max(1.0 - 0.75 * q2, 0.15);      // más fina en las puntas
  float k = smoothstep(0.9, -0.6, a) * smoothstep(-cola, -0.15 * cola, a) * smoothstep(1.0, 0.7, abs(b) / largo);
  k *= smoothstep(0.0, 0.10, e) * (1.0 - smoothstep(0.38, 0.95, e));
  k *= smoothstep(0.06 + 0.52 * e, 0.28 + 0.52 * e, trama + 0.45 * smoothstep(-0.5 * cola, 0.0, a));   // la espuma se abre en encaje
  vec2 filo = caja * 0.5 - abs(p - (c + 0.5) * caja);                                // nada llega al borde del casillero
  return k * hay * smoothstep(0.0, 4.0, min(filo.x, filo.y));
}
#endif
void main() {
  float alBorde = (q.y - c.y) * inclina / u, s = q.x / u;             // distancia a la línea exacta del partido
  float lisa = (q.y - c.x) * inclina / u, d = mix(alBorde, lisa, smoothstep(0.0, 14.0, lisa));
  // La ola no rompe toda junta: corre a lo largo de la playa.
  float demora = 0.10 * ruido(vec2(s * 0.0042, 3.0)) + 0.05 * ruido(vec2(s * 0.021, 8.0)) + s * 0.00004;
  float tt = t - demora, n = floor(tt), f = tt - n;
  float playa = c.z / u, adentro = -alBorde;
  float ag = min(lengua(f, n, s, playa), lengua(f + 1.0, n - 1.0, s, playa));
  ag = max(ag + min(3.0, 0.14 * playa) * (ruido(vec2(s * 0.06, t * 2.0)) - 0.5), -0.36 * playa);
  float filoAgua = min(ag, 0.0);
  float agua = smoothstep(-0.5, 0.5, (alBorde - filoAgua) * u);

  // Arena: la playa medida, una franja desde la línea de costa hacia adentro con su ancho en cada lugar. Detrás no hay arena.
  vec2 P = q / u;
  float a = dot(P, aire), b = dot(P, vec2(-aire.y, aire.x));
  float g1 = hash(floor(q * 1.6));
  vec4 suelo = vec4(cMojada, 1.0);
#ifdef ARENA
  float orillaTierra = playa + min(2.4, 0.16 * playa) * (fbm(vec2(s * 0.11, 4.0)) - 0.5) * 2.0;
  float seca = (1.0 - smoothstep(-1.6, 0.8, adentro - orillaTierra)) * smoothstep(0.4, 1.6, playa);
  float humedo = 0.85 * (1.0 - smoothstep(0.14, 0.52, adentro / max(playa, 1.0) + 0.10 * (ruido(vec2(s * 0.05, 5.0)) - 0.5)));
  vec2 L = P * vec2(0.034, 0.080);
  float loma = fbm(L) - fbm(L + vec2(0.10, 0.16));                    // luz de costado sobre las lomas
  float onda = sin(a * 0.95 + 7.0 * ruido(P * 0.035) + 1.6 * ruido(P * 0.16) - soplo * 0.004);
  onda *= smoothstep(0.30, 0.62, ruido(P * vec2(0.024, 0.05) + 17.0));  // las ondas van por manchones
  float g2 = hash(floor(q * 0.9) + 7.0);
  float luz = 1.0 + (1.0 - humedo) * (0.62 * loma + 0.050 * onda) + (0.13 - 0.07 * humedo) * (g1 - 0.5) - 0.14 * step(0.975, g2) + noche * 0.10 * step(0.985, g1);
  suelo = vec4(mix(cArena, cMojada, humedo) * luz, seca);
#endif

  // Agua.
  float z = clamp(d / prof, 0.0, 1.0);
  vec3 col = mix(cOrilla, cBaja, smoothstep(0.0, 0.16, z));
  float cuerpo = 0.0;
#ifdef AGUA
  col = mix(col, cHonda, smoothstep(0.10, 1.0, z));
  // Mar de fondo: lomos anchos y paralelos a la costa, con picado chico encima.
  float curva = 26.0 * (ruido(vec2(s * 0.004, lento * 0.03)) - 0.5);
  float dd = d + curva;
  float lomo = sin(dd * 0.052 + lento * 0.95 + 1.6 * ruido(vec2(s * 0.006, 2.0)));
  float lomo2 = sin(dd * 0.091 + s * 0.012 + lento * 1.25);
  float pic = fbm(vec2(s * 0.045, dd * 0.11 + lento * 0.55)) - 0.5;
  float altura = 0.5 * lomo + 0.24 * lomo2 + 1.1 * oveja.w * pic;
  float afuera = smoothstep(20.0, 120.0, d);
  col *= 1.0 + 0.085 * altura * afuera;
  col += (0.05 + 0.04 * noche) * smoothstep(0.62, 1.15, altura) * afuera * cEspuma;
  // Sin lectura reciente del viento: borreguitos mar adentro, pocos y fijos.
  float borrego = smoothstep(0.80, 0.90, fbm(vec2(s * 0.018 + 4.0, dd * 0.07 + lento * 0.22))) * smoothstep(0.45, 0.8, lomo);
  col = mix(col, cEspuma, 0.55 * borrego * afuera * oveja.z);
  // Con lectura: ovejitas según el viento medido (las cuentas están en portada.js y DATOS.md, sección 41).
  vec2 o = vec2(s, d) - corre.xy;
  float trama = 0.65 * ruido(o * vec2(0.26, 0.30)) + 0.35 * ruido(o * vec2(0.61, 0.70) + 9.0);
  float ov = oveja.x < 0.004 ? 0.0 : max(ovejitas(vec2(s, d + 0.5 * curva), vec2(64.0, 32.0), 0.0, trama), ovejitas(vec2(s + 20.0, d + 0.5 * curva + 9.0), vec2(48.0, 24.0), 130.0, trama));
  col = mix(col, cEspuma, 0.92 * ov * smoothstep(oveja.y, oveja.y + 70.0, d));

  // La ola: tau es cuánto hace que pasó la cresta por este punto (en ciclos).
  float fc = paso(d), tau = fract(tt - fc);
  float antes = 1.0 - tau;                                   // falta poco para que llegue
  float ola = floor(tt - fc);                                // qué ola pasó por acá; se numera por la cresta, para que cada ola sea una sola de punta a punta
  float rompiendo = rompe(d, s, ola);                        // de acá a la orilla ya es espuma
  float frente = smoothstep(0.0, 1.8 * punto / 330.0, tau);  // suaviza el borde de la cresta (unos dos puntos), para que no se vea en escalera
  float formada = smoothstep(240.0, 120.0, d);
  float cara = max(exp(-antes * antes * 1500.0), 1.0 - frente) * formada;       // pared oscura, delante de la cresta
  float lomoOla = exp(-tau * tau * 2600.0) * frente * formada;        // brillo del lomo
  col = mix(col, mix(cHonda, cBaja, 0.35), 0.55 * cara * (1.0 - 0.6 * rompe(d, s, ola + step(0.5, tau))));
  col = mix(col, mix(cOrilla, cEspuma, 0.35), 0.75 * lomoOla);
  // Filo blanco que aparece por partes antes de caer.
  float filo = exp(-tau * tau * 16000.0) * frente * smoothstep(168.0, 112.0, d + 40.0 * ruido(vec2(s * 0.017, ola)));
  // Rompiente: banda gruesa y revuelta detrás del frente; después, encaje que se deshace.
  float grano = fbm(vec2(s * 0.10, d * 0.16 - t * 14.0)), fino = ruido(vec2(s * 0.42, d * 0.5 - t * 22.0));
  float masa = rompiendo * frente * smoothstep(0.26, 0.0, tau) * smoothstep(0.34, 0.62, grano + 0.46 - tau * 3.4 + 0.22 * (fino - 0.5));
  float red = abs(fbm(vec2(s * 0.055 + 0.6 * sin(d * 0.05), d * 0.085 + t * 1.6)) - 0.5);
  float encaje = rompiendo * frente * smoothstep(0.62, 0.0, tau) * smoothstep(0.055 * (1.0 - tau) + 0.012, 0.0, red) * 0.85;
  float borde = smoothstep(mix(1.6, 5.0, smoothstep(0.0, 8.0, d)), 0.0, abs(d - ag)) * (0.55 + 0.45 * fino);
  float espuma = clamp(max(max(filo, masa), max(encaje, 0.8 * borde)), 0.0, 1.0);
  col = mix(col, cEspuma, espuma);
  // Playa arriba es una lámina fina: deja ver la arena mojada, con su borde de espuma.
  cuerpo = max(smoothstep(-1.0, 3.0, alBorde), max(0.42, espuma));
  // Entre la línea de costa y la lámina que se retira queda agua muy baja, más clara: no asoma arena.
  col = mix(col, mix(cOrilla, cEspuma, 0.30 - 0.22 * noche), (1.0 - smoothstep(ag - 8.0, ag + 2.0, d)) * (1.0 - espuma) * 0.7);
#endif

  vec3 fin = mix(suelo.rgb, mix(suelo.rgb, col, cuerpo), agua);
  float alfa = max(suelo.a, agua);
  // Velos de arena a ras del suelo: hilos largos que serpentean, se levantan en la arena seca y se deshacen a sotavento.
  float av = 0.0;
#ifdef ARENA
    // Salen de la playa y se apagan enseguida tierra adentro (o mar adentro, si sopla del campo).
    float lejos = 5.0 + 34.0 * max(haciaTierra, 0.0), mar = 26.0 * max(-haciaTierra, 0.0);
    float lugar = pow(1.0 - smoothstep(0.75 * playa, playa + lejos, adentro), 1.5) * (1.0 - smoothstep(-0.30 * playa, mar, d)) * smoothstep(0.4, 1.6, playa);
    float serpea = 16.0 * (ruido(vec2((a - soplo * 0.6) * 0.014, b * 0.012)) - 0.5) + 5.0 * (ruido(vec2((a - soplo * 0.7) * 0.045, b * 0.03)) - 0.5);
    float hilo = 0.6 * ruido(vec2((a - soplo) * 0.010, (b + serpea) * 0.10)) + 0.4 * ruido(vec2((a - soplo * 1.25) * 0.022, (b + serpea) * 0.27 + 11.0));
    av = racha(P) * lugar * (0.12 + 0.88 * smoothstep(0.28, 0.88, hilo)) * (0.80 + 0.40 * g1) * mix(0.95, 0.40, noche);
#endif
  gl_FragColor = vec4(fin * alfa * (1.0 - av) + cVelo * av, alfa + av - alfa * av) * apar;
}`;

  // Granos sueltos: cada uno nace en la arena, corre a saltos con el viento y se apaga. Todo sale de su semilla y del
  // camino del viento (soplo), así que no hay que mover nada desde el procesador.
  const VG = `
attribute vec3 base;         // un punto de la costa y el ancho de la playa ahí (px)
attribute vec4 semilla;
uniform vec2 res, partido; uniform float u, k, inclina, pend, apar, haciaTierra;   // partido: de qué x a qué x va el mapa (px)
varying float alfa, tono;
${AZAR}
void main() {
  float playa = base.z / u;
  float largo = 34.0 + 150.0 * semilla.x * semilla.x * semilla.x + 40.0 * semilla.y, camino = soplo * (0.72 + 0.5 * semilla.z) / largo + semilla.w * 7.0;
  float n = floor(camino), e = camino - n;
  vec2 az = vec2(hash(vec2(n, semilla.x * 256.0)), hash(vec2(n + 5.0, semilla.y * 256.0)));
  // Nace en la parte seca de la playa.
  float fondo = -playa * mix(0.30, 0.96, az.x), corre = (az.y - 0.5) * 8.0;
  vec2 p = base.xy / u + vec2(corre, corre * pend + fondo / inclina) + aire * largo * e;
  vec2 lado = vec2(-aire.y, aire.x);
  p += lado * (9.0 * (ruido(vec2((dot(p, aire) - soplo * 0.6) * 0.014, dot(p, lado) * 0.012)) - 0.5) + 2.0 * sin(e * 9.0 + semilla.y * 40.0));
  // Saltos cortos; unos pocos quedan en suspensión y suben más.
  float alto = semilla.y > 0.90 ? 18.0 * sin(e * 1.57) : 4.0 * semilla.z * abs(sin(e * (6.0 + 16.0 * semilla.w)));
  float r = racha(p);
  p.y -= alto * (0.4 + r);
  alfa = smoothstep(0.0, 0.07, e) * (1.0 - smoothstep(0.55, 1.0, e)) * smoothstep(0.02 + 0.5 * semilla.x, 0.16 + 0.6 * semilla.x, r) * (0.55 + 0.45 * semilla.w) * apar;
  tono = semilla.z;
  vec2 v = p * u;
  // Pasada la playa se va apagando, y sobre el mapa antes, para que no se confunda con los puntos de los datos.
  float dentro = smoothstep(partido.x - 30.0, partido.x + 10.0, v.x) * (1.0 - smoothstep(partido.y - 10.0, partido.y + 30.0, v.x));
  float pasada = haciaTierra * largo * e - fondo - playa;
  alfa *= 1.0 - (0.35 + 0.50 * dentro) * smoothstep(0.0, 26.0, pasada);
  // Con viento de tierra algún grano cae al mar, pero pocos y apagados.
  alfa *= 1.0 - 0.7 * smoothstep(-4.0, 10.0, fondo - haciaTierra * largo * e);
  gl_Position = alfa < 0.02 ? vec4(3.0, 3.0, 0.0, 1.0) : vec4(v.x / res.x * 2.0 - 1.0, 1.0 - v.y / res.y * 2.0, 0.0, 1.0);
  gl_PointSize = k * (1.3 + 1.1 * semilla.y * semilla.y);
}`;
  const FG = `
precision mediump float;
varying float alfa, tono; uniform vec3 cClaro, cOscuro;
void main() {
  float a = alfa * (1.0 - smoothstep(0.30, 0.52, length(gl_PointCoord - 0.5)));
  gl_FragColor = vec4(mix(cOscuro, cClaro, tono) * a, a);
}`;

  function crear(lienzo) {
    let gl = null;
    try { gl = lienzo.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" }); } catch (e) { gl = null; }
    if (!gl) return crearSimple(lienzo);
    const sh = (tipo, src) => {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const armar = (vs, fs) => {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    };
    // La escena se pinta en tres tramos para no calcular de más: tierra (solo arena), orilla (todo) y mar (solo agua).
    const TRAMOS = [["#define ARENA\n", -130, -26], ["#define ARENA\n#define AGUA\n", -26, 150], ["#define AGUA\n", 150, null]];
    let partes, progG = null;
    try { partes = TRAMOS.map(([que, desde, hasta]) => ({ prog: armar(VS, que + FS), desde, hasta })); } catch (e) {
      console.warn("El mar se dibuja en su versión simple.", e);
      const otro = lienzo.cloneNode(false);          // un lienzo ya usado por la placa no admite otro tipo de dibujo
      lienzo.replaceWith(otro);
      return crearSimple(otro);
    }
    try { progG = armar(VG, FG); } catch (e) { console.warn("Sin granos sueltos.", e); }
    const uniformes = (p, nombres) => Object.fromEntries(nombres.map((n) => [n, gl.getUniformLocation(p, n)]));
    partes.forEach((q) => { q.U = uniformes(q.prog, ["res", "tramo", "t", "u", "punto", "inclina", "prof", "apar", "cOrilla", "cBaja", "cHonda", "cEspuma", "cArena", "cMojada", "cVelo", "noche", "haciaTierra", "aire", "soplo", "rafaga", "lento", "oveja", "corre"]); });
    const G = progG && uniformes(progG, ["res", "partido", "haciaTierra", "u", "k", "inclina", "pend", "apar", "aire", "soplo", "rafaga", "cClaro", "cOscuro"]);
    const buf = gl.createBuffer(), bufG = gl.createBuffer(), L = (p, n) => gl.getAttribLocation(p, n);
    let vertices = 0, granos = 0, normal = [0, -1], alivio = 1;      // alivio: baja en los equipos lentos
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());    // la única textura: queda puesta en el lugar 0, el que leen los programas
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, tablaAzar());
    for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST);
    return {
      aliviar() { if (alivio < 0.55) return false; alivio *= 0.72; return true; },   // después hay que volver a medir
      // costa(x): altura de la costa en px para cada x; pendiente: la media, para medir distancias en perpendicular.
      // borde: [x, y, ancho de la playa] de la línea de costa exacta, de izquierda a derecha y de lado a lado de la pantalla.
      medir(ancho, alto, costa, pendiente, escala, chico, partido, borde) {
        const k = Math.min(window.devicePixelRatio || 1, chico ? 1.5 : ancho > 1500 ? 1 : 1.25) * alivio, incl = Math.cos(Math.atan(pendiente));
        lienzo.width = Math.round(ancho * k); lienzo.height = Math.round(alto * k);
        gl.viewport(0, 0, lienzo.width, lienzo.height);
        normal = [pendiente * incl, -incl];          // tierra adentro
        const v = [];
        for (const [x, y, w] of borde) { const c = costa(x); v.push(x / ancho, 0, c, y, w, x / ancho, 1, c, y, w); }
        vertices = v.length / 5;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
        const px = escala / incl, fondo = alto + Math.abs(pendiente) * ancho;     // hasta más allá del borde de abajo
        partes.forEach(({ prog, U, desde, hasta }) => {
          gl.useProgram(prog);
          gl.uniform2f(U.res, ancho, alto); gl.uniform1f(U.u, escala); gl.uniform1f(U.punto, 1 / (k * escala)); gl.uniform1f(U.inclina, incl);
          gl.uniform2f(U.tramo, desde * px, hasta === null ? Math.max(fondo, desde * px + 1) : hasta * px);
          gl.uniform1f(U.prof, Math.max(260, alto * 0.7) / escala);
        });
        if (!progG) return;
        const g = [];
        granos = Math.round(Math.min(9000, ancho / escala * 7) * alivio * alivio);
        // Más granos donde la playa es más ancha: se reparten por superficie.
        const acum = [0];
        for (let i = 1; i < borde.length; i++) acum.push(acum[i - 1] + Math.max(0, borde[i][0] - borde[i - 1][0]) * (borde[i][2] + borde[i - 1][2]));
        for (let i = 0; i < granos; i++) {
          const z = Math.random() * acum[acum.length - 1];
          let a = 0, b = acum.length - 1;
          while (b - a > 1) { const m = (a + b) >> 1; if (acum[m] <= z) a = m; else b = m; }
          const f = (z - acum[a]) / ((acum[b] - acum[a]) || 1), [x1, y1, w1] = borde[a], [x2, y2, w2] = borde[b];
          g.push(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, w1 + (w2 - w1) * f, Math.random(), Math.random(), Math.random(), Math.random());
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, bufG);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g), gl.STATIC_DRAW);
        gl.useProgram(progG);
        gl.uniform2f(G.res, ancho, alto); gl.uniform2f(G.partido, partido[0], partido[1]); gl.uniform1f(G.u, escala); gl.uniform1f(G.k, k);
        gl.uniform1f(G.inclina, incl); gl.uniform1f(G.pend, pendiente);
      },
      colores(c, noche) {
        partes.forEach(({ prog, U }) => {
          gl.useProgram(prog);
          gl.uniform3fv(U.cOrilla, rgb(c.orilla)); gl.uniform3fv(U.cBaja, rgb(c.baja)); gl.uniform3fv(U.cHonda, rgb(c.honda));
          gl.uniform3fv(U.cEspuma, rgb(c.espuma)); gl.uniform3fv(U.cArena, rgb(c.arena)); gl.uniform3fv(U.cMojada, rgb(c.mojada));
          gl.uniform3fv(U.cVelo, rgb(c.velo)); gl.uniform1f(U.noche, noche ? 1 : 0);
        });
        if (progG) { gl.useProgram(progG); gl.uniform3fv(G.cClaro, rgb(c.granoClaro)); gl.uniform3fv(G.cOscuro, rgb(c.granoOscuro)); }
      },
      // viento: { x, y } hacia dónde va en pantalla, soplo (camino hecho) y rafaga (0 a 1); mar: lo que ese viento hace en el agua.
      dibujar(segundos, aparicion, viento) {
        const soplar = (V) => { gl.uniform2f(V.aire, viento.x, viento.y); gl.uniform1f(V.soplo, viento.soplo); gl.uniform1f(V.rafaga, viento.rafaga); gl.uniform1f(V.apar, aparicion); };
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.disable(gl.BLEND);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        partes.forEach(({ prog, U }) => {
          const p = L(prog, "p"), y = L(prog, "y");
          gl.useProgram(prog);
          gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 20, 0);
          gl.enableVertexAttribArray(y); gl.vertexAttribPointer(y, 3, gl.FLOAT, false, 20, 8);
          gl.uniform1f(U.t, (segundos / CICLO) % 512); gl.uniform1f(U.haciaTierra, viento.x * normal[0] + viento.y * normal[1]);
          const m = viento.mar || { lento: segundos, cuantas: 0, desde: 200, medido: 0, picado: 1, corre: [0, 0], va: [0, -1] };
          gl.uniform1f(U.lento, m.lento); gl.uniform4f(U.oveja, m.cuantas, m.desde, 1 - m.medido, m.picado); gl.uniform4f(U.corre, m.corre[0], m.corre[1], m.va[0], m.va[1]);
          soplar(U);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, vertices);
        });
        if (!progG || viento.rafaga < 0.02) return;
        gl.useProgram(progG); gl.enable(gl.BLEND);
        gl.bindBuffer(gl.ARRAY_BUFFER, bufG);
        const b = L(progG, "base"), m = L(progG, "semilla");
        gl.enableVertexAttribArray(b); gl.vertexAttribPointer(b, 3, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(m); gl.vertexAttribPointer(m, 4, gl.FLOAT, false, 28, 12);
        gl.uniform1f(G.haciaTierra, viento.x * normal[0] + viento.y * normal[1]);
        soplar(G);
        gl.drawArrays(gl.POINTS, 0, granos);
      },
    };
  }

  // Versión simple, sin placa de video: misma costa y mismos colores, con franjas y líneas de espuma, pero quieta.
  // La usan los equipos que no tienen o no permiten WebGL; sin ella la portada quedaba con un hueco. Se probó en
  // movimiento y trababa la página varios segundos: en esos equipos todo lo dibuja el procesador.
  function crearSimple(lienzo) {
    const x2 = lienzo.getContext("2d");
    if (!x2) return null;
    let W = 0, H = 0, u = 1, pend = 0, prof = 300, k = 1, base = [], linea = [], C = null, listo = false;
    const PASO = 10, inv = () => Math.sqrt(1 + pend * pend) * u;      // de distancia a la orilla a píxeles hacia abajo
    const alfa = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;
    const onda = (x, s) => Math.sin(x * 0.013 + s * 1.7) * 0.6 + Math.sin(x * 0.037 + s * 2.9) * 0.4;
    const punto = (i, d, vaiven, s) => base[i] + (d + vaiven * onda(i * PASO / u, s)) * inv();
    // Franja entre dos distancias a la orilla; sin la segunda, llega hasta el fondo.
    const franja = (d1, d2, vaiven, s, color) => {
      const n = base.length;
      x2.beginPath();
      for (let i = 0; i < n; i++) x2.lineTo(i * PASO, punto(i, d1, vaiven, s));
      if (d2 === null) { x2.lineTo(W + PASO, H + 4); x2.lineTo(0, H + 4); }
      else for (let i = n - 1; i >= 0; i--) x2.lineTo(i * PASO, punto(i, d2, vaiven, s));
      x2.closePath(); x2.fillStyle = color; x2.fill();
    };
    const espuma = (d, vaiven, s, ancho, a) => franja(d - ancho / 2, d + ancho / 2, vaiven, s, alfa(C.espuma, a));
    return {
      quieto: true,
      medir(ancho, alto, costa, pendiente, escala, chico, partido, borde) {
        linea = borde; W = ancho; H = alto; u = escala; pend = pendiente; prof = Math.max(260, alto * 0.7) / escala;
        k = chico ? Math.min(window.devicePixelRatio || 1, 1.5) : 1;
        lienzo.width = Math.round(W * k); lienzo.height = Math.round(H * k);
        base = []; for (let x = 0; x <= W + PASO; x += PASO) base.push(costa(x));
        listo = false;
      },
      colores(c) { C = c; listo = false; },
      dibujar() {
        if (listo || !C || !base.length) return;
        listo = true;
        x2.setTransform(k, 0, 0, k, 0, 0); x2.clearRect(0, 0, W, H);
        // La playa: del borde del agua hacia tierra, con su ancho en cada lugar.
        const playa = (p1, p2, color) => {
          x2.beginPath();
          linea.forEach(([x, y, w]) => x2.lineTo(x, y - w * p1 * inv() / u));
          for (let i = linea.length - 1; i >= 0; i--) x2.lineTo(linea[i][0], linea[i][1] - linea[i][2] * p2 * inv() / u);
          x2.closePath(); x2.fillStyle = color; x2.fill();
        };
        playa(-0.05, 1, C.arena); playa(-0.05, 0.42, alfa(C.mojada, 0.45)); playa(-0.05, 0.26, alfa(C.mojada, 0.5));
        for (let i = 1; i < linea.length; i++) {                  // granos sobre la arena
          const [xa, ya, wa] = linea[i - 1], [xb, yb, wb] = linea[i];
          for (let n = (xb - xa) * (wa + wb) * 0.10; n > Math.random(); n--) {
            const f = Math.random(), h = (0.1 + 0.88 * Math.random()) * (wa + (wb - wa) * f);
            x2.fillStyle = alfa(Math.random() < 0.5 ? C.granoClaro : C.granoOscuro, 0.15 + 0.35 * Math.random());
            x2.fillRect(xa + (xb - xa) * f, ya + (yb - ya) * f - h * inv() / u, 1.1, 1.1);
          }
        }
        const m = W / 2, y0 = base[Math.floor(base.length / 2)], px = prof * u / Math.hypot(1, pend);
        const g = x2.createLinearGradient(m, y0, m - pend * px, y0 + px);
        g.addColorStop(0, C.orilla); g.addColorStop(0.16, C.baja); g.addColorStop(1, C.honda);
        // El agua empieza justo en la línea de costa del partido.
        x2.beginPath(); linea.forEach(([x, y]) => x2.lineTo(x, y)); x2.lineTo(W + PASO, H + 4); x2.lineTo(-PASO, H + 4); x2.closePath();
        x2.save(); x2.fillStyle = g; x2.fill(); x2.clip();           // la espuma tampoco pasa a tierra
        espuma(5, 3, 2, 2.4, 0.7);
        // Tres olas en camino: la primera ya rompió, las otras vienen de lejos.
        [[62, 1], [176, 2], [318, 3]].forEach(([d, s]) => {
          const lejos = Math.max(0, Math.min(1, (420 - d) / 300)), rota = Math.max(0, Math.min(1, (112 - d) / 40));
          const vaiven = 7 + 7 * (1 - lejos);
          franja(d - 11, d - 2, vaiven, s, alfa(C.honda, 0.20 * lejos * (1 - rota)));
          espuma(d + 9 + 14 * rota, vaiven, s, 12 + 26 * rota, 0.10 * lejos + 0.20 * rota);
          espuma(d + 4 * rota, vaiven, s, 1.6 + 7 * rota, 0.45 * lejos + 0.45 * rota);
        });
        x2.restore();
      },
    };
  }

  // ---------- Sonido ----------
  // Ruido blanco, rosa y marrón en bucles largos; cada ola toma un pedazo distinto.
  function ruidos(ctx) {
    const hacer = (seg, gen) => {
      const b = ctx.createBuffer(2, Math.round(seg * ctx.sampleRate), ctx.sampleRate);
      for (let c = 0; c < 2; c++) gen(b.getChannelData(c));
      return b;
    };
    const blanco = hacer(7, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    const rosa = hacer(9, (d) => {
      let a = 0, b = 0, c = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
        d[i] = (a + b + c + w * 0.1848) * 0.19;
      }
    });
    const marron = hacer(11, (d) => {
      let a = 0;
      for (let i = 0; i < d.length; i++) { a = (a + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = a * 3.2; }
    });
    // Burbujas: chasquidos muy cortos y sueltos, para la espuma que se deshace.
    const burbujas = hacer(6, (d) => {
      const sr = ctx.sampleRate;
      for (let k = 0; k < 900; k++) {
        const i0 = Math.floor(Math.random() * (d.length - 900)), f = 1400 + Math.random() * 5200, a = Math.pow(Math.random(), 3) * 0.7, n = 120 + Math.random() * 600;
        for (let i = 0; i < n; i++) d[i0 + i] += a * Math.sin(2 * Math.PI * f * (1 + i / n * 0.35) * i / sr) * Math.exp(-5 * i / n);
      }
    });
    for (const b of [blanco, rosa, marron]) {                 // costura del bucle, sin salto
      const n = Math.round(ctx.sampleRate * 0.25);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c), L = d.length;
        for (let i = 0; i < n; i++) { const k = i / n; d[L - n + i] = d[L - n + i] * Math.sqrt(1 - k) + d[n - 1 - i] * Math.sqrt(k); }
      }
    }
    return { blanco, rosa, marron, burbujas };
  }

  function crearSonido(ctx, destino) {
    const R = ruidos(ctx);
    const salida = ctx.createGain(); salida.gain.value = 0.9;
    const tope = ctx.createDynamicsCompressor();
    tope.threshold.value = -14; tope.knee.value = 12; tope.ratio.value = 4; tope.attack.value = 0.006; tope.release.value = 0.28;
    salida.connect(tope); tope.connect(destino);
    const vivos = new Set();

    function capa(buffer, filtros, desde, dura, bucle) {
      const f = ctx.createBufferSource(); f.buffer = buffer; f.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      let nodo = f;
      for (const x of filtros) { nodo.connect(x); nodo = x; }
      nodo.connect(g);
      f.start(desde, Math.random() * buffer.duration * 0.8);
      if (!bucle) f.stop(desde + dura);
      vivos.add(f); f.onended = () => vivos.delete(f);
      return g;
    }
    const filtro = (tipo, hz, q) => { const f = ctx.createBiquadFilter(); f.type = tipo; f.frequency.value = hz; f.Q.value = q == null ? 0.7 : q; return f; };
    const curva = (p, puntos) => {
      p.setValueAtTime(Math.max(puntos[0][1], 0.0001), puntos[0][0]);
      for (let i = 1; i < puntos.length; i++) p.exponentialRampToValueAtTime(Math.max(puntos[i][1], 0.0001), puntos[i][0]);
    };

    // Fondo: el mar lejos, casi parejo.
    function fondo(desde) {
      const g = capa(R.marron, [filtro("highpass", 55), filtro("lowpass", 420)], desde, 0, true);
      g.gain.setValueAtTime(0.0001, desde); g.gain.linearRampToValueAtTime(0.20, desde + 1.6); g.connect(salida);
      const h = capa(R.rosa, [filtro("bandpass", 900, 0.4)], desde, 0, true);
      h.gain.setValueAtTime(0.0001, desde); h.gain.linearRampToValueAtTime(0.045, desde + 2.2); h.connect(salida);
    }

    // Una ola que rompe en el instante T: crece, cae, corre por la arena y se retira.
    // ritmo: cuánto más rápido va el mar (1, lo de siempre); la ola que se oye se acorta igual que la que se ve.
    function ola(T, ahora, ritmo) {
      const fuerza = 0.85 + Math.random() * 0.3, lado = Math.random() < 0.5 ? -1 : 1;
      const en = (s) => Math.max(ahora + 0.01, T + s / ritmo);
      const paneo = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const sale = paneo || ctx.createGain();
      if (paneo) { paneo.pan.setValueAtTime(-0.45 * lado, en(-2)); paneo.pan.linearRampToValueAtTime(0.4 * lado, en(3.2)); }
      sale.connect(salida);
      // 1. Se levanta: rugido grave que se abre.
      const f1 = filtro("lowpass", 180, 0.5), a = capa(R.marron, [filtro("highpass", 40), f1], en(-2.6), 6.6);
      curva(f1.frequency, [[en(-2.6), 160], [en(-0.1), 520], [en(1.4), 260]]);
      curva(a.gain, [[en(-2.6), 0.0001], [en(-0.25), 0.42 * fuerza], [en(0.05), 0.95 * fuerza], [en(0.7), 0.42 * fuerza], [en(3.6), 0.0001]]);
      a.connect(sale);
      // 2. Cae: golpe ancho, brillante, que se oscurece enseguida. Dos golpes seguidos, porque la ola corre.
      [[0, 1], [0.34 + Math.random() * 0.22, 0.62]].forEach(([d, k]) => {
        const f2 = filtro("lowpass", 800, 0.4), b = capa(R.rosa, [filtro("highpass", 110), f2], en(d - 0.22), 4.4);
        curva(f2.frequency, [[en(d - 0.22), 700], [en(d + 0.10), 7600], [en(d + 0.9), 2600], [en(d + 3.2), 900]]);
        curva(b.gain, [[en(d - 0.22), 0.0001], [en(d + 0.07), 0.95 * fuerza * k], [en(d + 0.55), 0.46 * fuerza * k], [en(d + 1.8), 0.14 * fuerza * k], [en(d + 4), 0.0001]]);
        b.connect(sale);
      });
      // 3. Corre por la arena: siseo que sube y baja.
      const f3 = filtro("bandpass", 2400, 0.5), c = capa(R.blanco, [filtro("highpass", 900), f3], en(0.35), 5.4);
      curva(f3.frequency, [[en(0.35), 1500], [en(1.7), 3600], [en(3.2), 4800], [en(5.6), 2600]]);
      curva(c.gain, [[en(0.35), 0.0001], [en(1.5), 0.15 * fuerza], [en(2.6), 0.10 * fuerza], [en(4.2), 0.045 * fuerza], [en(5.7), 0.0001]]);
      c.connect(sale);
      // 4. Se retira: burbujas y arrastre.
      const e = capa(R.burbujas, [filtro("highpass", 1200)], en(1.6), 5);
      curva(e.gain, [[en(1.6), 0.0001], [en(2.6), 0.16 * fuerza], [en(4.2), 0.10 * fuerza], [en(6.5), 0.0001]]);
      e.connect(sale);
    }
    return { fondo, ola, salida, cortar() { vivos.forEach((f) => { try { f.stop(); } catch (e) { /* ya terminó */ } }); vivos.clear(); } };
  }

  window.MarPortada = { CICLO, ROMPE, crear, crearSonido };
})();
