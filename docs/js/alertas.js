/* Alertas del SMN para el partido, leídas de datos/alertas_smn.json (lo actualiza cada hora el workflow
 * alertas-smn.yml). Lo usa la portada (index.html). El mapa ya no las muestra
 * (decisión del Observatorio, 23/12/2026: repetía lo de la portada).
 * No se deduce nada que el archivo no diga: ni el color de la alerta ni localidades que el SMN no nombra
 * (las localidades salen de cruzar el polígono del aviso con las del IGN, en scripts/archivar_alertas_smn.py).
 */
(function () {
  "use strict";

  const ARCHIVO = "datos/alertas_smn.json";
  const PAGINA_SMN = "https://www.smn.gob.ar/alertas";

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // "2026-09-29T09:00:00-03:00" pasa a "29-09-2026 09:00" (hora que informa el SMN, la de la Argentina).
  function fechaHora(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || "");
    return m ? m[3] + "-" + m[2] + "-" + m[1] + " " + m[4] + ":" + m[5] : esc(iso || "s/d");
  }

  // Lo mismo sin el año, para el resumen: "29-09 09:00".
  function fechaCorta(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || "");
    return m ? m[3] + "-" + m[2] + " " + m[4] + ":" + m[5] : esc(iso || "s/d");
  }

  function lista(xs) {
    return xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1];
  }

  function cargar() {
    return fetch(ARCHIVO).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  // Los mensajes de un mismo evento, vigencia y nivel (uno por zona, más sus actualizaciones) forman un episodio; de
  // cada uno se toma el mensaje más reciente. El nivel va en la clave: una alerta amarilla y una naranja del mismo
  // evento y horario son dos alertas, para zonas distintas (09/12/2026: amarilla en el partido y naranja en su noreste).
  function episodios(a) {
    const grupos = {};
    (a.alertas || []).forEach(function (x) {
      const k = [x.tipo, x.evento, x.inicio, x.fin, x.severidad || ""].join("|");
      const e = grupos[k] || (grupos[k] = { x: x, primero: x.enviado || "", localidades: {}, todo: false, severidades: {} });
      if ((x.enviado || "") > (e.x.enviado || "")) e.x = x;
      if ((x.enviado || "") < e.primero) e.primero = x.enviado || "";
      (x.localidades || []).forEach(function (l) { e.localidades[l] = true; });
      if (x.alcance === "todo el partido") e.todo = true;
      if (x.severidad) e.severidades[x.severidad] = true;
    });
    return Object.keys(grupos).map(function (k) {
      const e = grupos[k];
      return {
        x: e.x, todo: e.todo,
        localidades: Object.keys(e.localidades).sort(),
        severidades: Object.keys(e.severidades),
        desde: Date.parse(e.x.inicio), hasta: Date.parse(e.x.fin), emitida: Date.parse(e.primero),
      };
    });
  }

  // Dos episodios vigentes del mismo evento y nivel que se superponen en el tiempo se muestran como uno solo, el que
  // termina más tarde (decisión del Observatorio, 28/11/2026: ese día el SMN actualizó las tormentas con una vigencia hasta
  // las 20:59 para zonas que tocan el partido sin contener localidades, y otra hasta las 02:59 con seis localidades).
  // Solo se deja de mostrar el que no agrega nada: lleva el mismo ícono (por ejemplo, no habla de actividad eléctrica
  // si el otro no), sus localidades ya están en el otro y no alcanza todo el partido si el otro no. Si agrega algo, se
  // muestran los dos.
  function unirSuperpuestos(vigentes) {
    const quedan = [];
    vigentes.slice().sort(function (p, q) { return q.hasta - p.hasta; }).forEach(function (e) {
      const cubre = quedan.some(function (k) {
        return nombre(k) === nombre(e) && severidadMayor(k) === severidadMayor(e) && claveIcono(k) === claveIcono(e) &&
          e.desde < k.hasta && k.desde < e.hasta &&
          (!e.todo || k.todo) && e.localidades.every(function (l) { return k.localidades.indexOf(l) >= 0; });
      });
      if (!cubre) quedan.push(e);
    });
    return quedan.sort(function (p, q) { return p.hasta - q.hasta; });
  }

  // Una alerta rige desde que el SMN la emite hasta que vence, aunque el fenómeno se espere para más tarde (decisión del
  // Observatorio, 30/11/2026: "el alerta debe publicarse desde su conocimiento no a partir del minuto que comienza el hecho
  // porque sino no es una alerta"). Es lo que dice el estándar CAP: el aviso rige desde "effective" (si falta, "sent")
  // hasta "expires", y "onset" es el comienzo esperado del fenómeno ("inicio" en el archivo).
  // Las alertas salen de los mensajes que el canal del SMN sigue publicando ("en_canal", lo anota el archivador): el SMN
  // deja en el canal solo la última versión de cada alerta, así que una versión reemplazada no vuelve a aparecer. Una
  // copia del archivo anterior a "en_canal" se lee como antes, por la hora del fenómeno: sin saber qué sigue publicado,
  // contar desde la emisión haría reaparecer las versiones reemplazadas.
  function estado(a, ahora) {
    const eps = episodios(a);
    const t = ahora == null ? Date.now() : ahora;
    const conCanal = Array.isArray(a.en_canal);
    const vigentes = !conCanal
      ? unirSuperpuestos(eps.filter(function (e) { return e.desde <= t && e.hasta > t; }))
      : unirSuperpuestos(episodios({
          alertas: (a.alertas || []).filter(function (x) { return a.en_canal.indexOf(x.id) >= 0; }),
        // Lo que el canal sigue publicando ya fue emitido: no se compara con la hora de emisión, que el SMN a veces
        // publica adelantada (11/12/2026: la hora de Greenwich marcada como de la Argentina).
        }).filter(function (e) { return e.hasta > t; }))
          .sort(function (p, q) { return p.desde - q.desde || p.hasta - q.hasta; });
    vigentes.forEach(function (e) { e.empezo = e.desde <= t; });
    const ultima = eps.slice().sort(function (p, q) { return (q.x.enviado || "").localeCompare(p.x.enviado || ""); })[0] || null;
    return { vigentes: vigentes, conCanal: conCanal, ultima: ultima };
  }

  const ORDEN = ["Menor", "Moderada", "Severa", "Extrema"];
  function severidadMayor(e) {
    return e.severidades.slice().sort(function (p, q) { return ORDEN.indexOf(q) - ORDEN.indexOf(p); })[0] || "s/d";
  }

  // Nivel de la alerta con el nombre que usa la gente: el color (decisión del Observatorio, 14/11/2026).
  // El mensaje CAP de una alerta no trae el color, solo la severidad; la correspondencia es la convención
  // adoptada (moderada, amarilla; severa, naranja; extrema, roja). Ver DATOS.md, sección del SMN.
  const COLOR = { Moderada: "Alerta amarilla", Severa: "Alerta naranja", Extrema: "Alerta roja" };
  // Motosierra dibujada para el cartel de alertas sin publicar (no hay una en Lucide): motor con manija, espada y cadena.
  const MOTOSIERRA = '<svg class="motosierra" viewBox="0 0 32 20" width="34" height="21" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    'stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Motosierra">' +
    '<rect x="3" y="7" width="11" height="9" rx="2.2"/>' +
    '<path d="M5.5 7V5.2a2 2 0 0 1 2-2h4.6"/>' +
    '<path d="M3 11.5H1.2"/>' +
    '<circle cx="8.5" cy="11.5" r="1.6"/>' +
    '<path d="M14 9.5h13.5a2.5 2.5 0 0 1 0 5H14"/>' +
    '<path d="M15 9.5l1-1.3 1 1.3 1-1.3 1 1.3 1-1.3 1 1.3 1-1.3 1 1.3 1-1.3 1 1.3 1-1.3 1 1.3" stroke-width="1.1"/>' +
    "</svg>";

  function nivel(sev) {
    return COLOR[sev] || "Severidad " + String(sev || "s/d").toLowerCase();
  }
  // Rótulo de un episodio: un aviso a corto plazo sin severidad (el SMN no la informa en su página) se nombra como tal
  // en lugar de "Severidad s/d".
  function rotulo(e) {
    const sev = severidadMayor(e);
    if (e.x.tipo !== "aviso a corto plazo") return sev;
    return COLOR[sev] ? "aviso-" + sev : "aviso";
  }

  // El nivel se distingue por el texto, por el ícono (triángulo hueco, lleno u octógono) y por el color.
  function chip(sev) {
    if (sev === "aviso") {
      return '<span class="sev sev-aviso"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">' +
        '<path d="M12 3 22 20H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v5M12 17v1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
        "</svg>Aviso a corto plazo</span>";
    }
    // Un aviso a corto plazo con nivel se rotula "Aviso amarillo/naranja/rojo", como lo titula el SMN.
    const esAviso = String(sev).indexOf("aviso-") === 0;
    if (esAviso) sev = sev.slice(6);
    const clase = { Menor: "menor", Moderada: "moderada", Severa: "severa", Extrema: "extrema" }[sev] || "sd";
    const icono = clase === "extrema"
      ? '<path d="M8 1h8l7 7v8l-7 7H8l-7-7V8z" fill="currentColor"/><path d="M12 6v8M12 17v1.5" class="sev-signo" stroke-width="2.4" stroke-linecap="round"/>'
      : clase === "severa"
        ? '<path d="M12 2 23 21H1z" fill="currentColor"/><path d="M12 9v5M12 17v1" class="sev-signo" stroke-width="2.4" stroke-linecap="round"/>'
        : '<path d="M12 3 22 20H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v5M12 17v1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    return '<span class="sev sev-' + clase + '"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">' + icono +
      "</svg>" + esc(esAviso ? nivel(sev).replace("Alerta", "Aviso").replace("amarilla", "amarillo").replace("roja", "rojo") : nivel(sev)) + "</span>";
  }

  // En las alertas de viento se suma el sector que dice el texto del SMN ("vientos del sudeste" pasa a "Viento del SE";
  // decisión del Observatorio, 30/11/2026). Si el texto no lo dice, va sin sector.
  const SECTOR = { norte: "N", sur: "S", este: "E", oeste: "O", noreste: "NE", nordeste: "NE", noroeste: "NO",
    sudeste: "SE", sureste: "SE", sudoeste: "SO", suroeste: "SO" };
  function sectorViento(e) {
    const m = /vientos?\s+del\s+(?:sector\s+)?(noreste|nordeste|noroeste|sudeste|sureste|sudoeste|suroeste|norte|sur|este|oeste)\b/i
      .exec(e.x.descripcion || "");
    return m ? SECTOR[m[1].toLowerCase()] : null;
  }

  function nombre(e) {
    const base = e.x.tipo === "alerta" ? e.x.evento : e.x.titular || e.x.evento;
    const sector = /viento/i.test(base) ? sectorViento(e) : null;
    return sector ? base + " del " + sector : base;
  }

  // Ícono del fenómeno, con dibujos de Lucide (vendor/lucide/iconos.js). Decisiones del Observatorio, 28/11/2026: calor,
  // termómetro con sol; tormentas, nube con rayo solo si el texto del SMN habla de actividad eléctrica ("el ícono de
  // tormentas no puede ir con un rayo a menos que sea eléctrica") y, si no, nube con lluvia y viento. 30/11/2026: viento,
  // el mismo dibujo simple que el inventario usa para "Vendaval". Un fenómeno sin ícono asignado va sin ícono.
  function claveIcono(e) {
    const texto = (e.x.evento || "") + " " + (e.x.titular || "");
    if (/calor/i.test(texto)) return "thermometer-sun";
    if (/tormenta/i.test(texto)) return /actividad el[ée]ctrica/i.test(e.x.descripcion || "") ? "cloud-lightning" : "cloud-rain-wind";
    if (/viento/i.test(texto)) return "wind";
    if (/lluvia/i.test(texto)) return "cloud-rain";
    return null;
  }
  function iconoEvento(e) {
    const clave = claveIcono(e);
    const trazos = clave && window.ICONOS && window.ICONOS[clave];
    return trazos
      ? '<svg class="alerta-icono" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + trazos + "</svg>"
      : "";
  }

  function periodo(e) {
    return "Del " + fechaHora(e.x.inicio) + " al " + fechaHora(e.x.fin);
  }

  function alcanzadas(e) {
    // Una alerta cargada a mano puede traer la zona tal como la describe quien la informó ("zona"); si no trae
    // localidades, no se afirma que la zona no contenga ninguna: no se sabe.
    if (e.x.zona) return "Zona: " + esc(e.x.zona) + (e.localidades.length ? ". Localidades dentro: " + esc(lista(e.localidades)) : "");
    if (e.todo) return "Todo el partido" + (e.localidades.length ? " (" + esc(lista(e.localidades)) + ")" : "");
    return e.localidades.length
      ? "Localidades dentro de la zona: " + esc(lista(e.localidades))
      : "La zona toca el partido, pero no contiene ninguna de sus localidades";
  }

  // El XML del SMN se dibuja con una hoja XSLT que Chrome ya no procesa: el texto se muestra acá y el XML
  // queda como respaldo, avisando qué es.
  function enlaceXML(e, texto) {
    return '<a href="' + esc(e.x.url) + '" target="_blank" rel="noopener">' + texto + "</a>";
  }

  function ficha(e, compacto) {
    const texto = !e.x.descripcion ? "" : compacto
      ? '<p class="alerta-dato alerta-descripcion">' + esc(e.x.descripcion) + "</p>"
      : '<details class="alerta-texto"><summary>Texto del aviso</summary><p>' + esc(e.x.descripcion) + "</p></details>";
    return '<div class="alerta-smn">' +
      '<p class="alerta-dato"><strong>' + esc(nombre(e)) + "</strong>. " + periodo(e) + ".</p>" +
      '<p class="alerta-dato">' + alcanzadas(e) + ".</p>" + texto +
      (e.x.carga_manual
        ? (e.x.cargado
          ? '<p class="alerta-dato alerta-xml">Cargada a mano el ' + fechaHora(e.x.cargado) + " con lo que muestra el sitio del SMN, porque no llegó a su canal de datos. " +
            enlaceXML(e, "Alertas en smn.gob.ar") + ".</p>"
          : '<p class="alerta-dato alerta-xml">Emitido el ' + fechaHora(e.x.enviado) + ". " + enlaceXML(e, "Avisos a corto plazo del SMN") +
            ". Este aviso no llegó al canal de datos del SMN: se cargó a mano con el texto de su sitio.</p>")
        : '<p class="alerta-dato alerta-xml">Emitido el ' + fechaHora(e.x.enviado) + ". " + enlaceXML(e, "Aviso original del SMN") +
          " (archivo XML; algunos navegadores lo muestran sin formato).</p>") +
      "</div>";
  }

  /* HTML del bloque completo: un desplegable cuyo resumen es el título y el tipo de alerta. En el celular
   * ("compacto") llega cerrado y se abre al tocarlo (pedido del Observatorio, 02/11/2026); en la computadora, abierto.
   * "conexion" es false cuando se muestra la copia guardada. */
  /* Registro manual "sin alertas" (datos/alertas_smn.json, campo sin_alertas_manual): se usa mientras no venza. */
  function sinAlertasManual(a, ahora) {
    const m = a && a.sin_alertas_manual;
    return !!(m && m.emision && m.vence && Date.parse(m.vence) > (ahora || Date.now()));
  }

  function bloque(a, ahora, conexion, compacto) {
    const s = estado(a, ahora);
    let resumen, cuerpo;
    if (s.vigentes.length) {
      // Al lado del nombre, cuándo: "desde" si el fenómeno todavía no empezó y "hasta" si ya empezó.
      resumen = '<h3 class="alertas-titulo">' + (s.vigentes.length === 1 ? "Alerta vigente del SMN" : s.vigentes.length + " alertas vigentes del SMN") +
        " para el partido</h3>" +
        s.vigentes.map(function (e) {
          return '<span class="alerta-cabeza">' + chip(rotulo(e)) + '<strong class="alerta-evento">' + iconoEvento(e) + esc(nombre(e)) + "</strong>" +
            '<span class="alerta-cuando">' + (e.empezo ? "hasta el " + fechaCorta(e.x.fin) : "desde el " + fechaCorta(e.x.inicio)) + "</span></span>";
        }).join("");
      cuerpo = s.vigentes.map(function (e) { return ficha(e, compacto); }).join("");
      // Si el canal dejó de entregar mensajes, se aclara que estas alertas son las de la última lectura buena.
      if (a.canal_sin_mensajes) {
        cuerpo += '<p class="alertas-nota">El canal de datos del SMN no entrega mensajes desde el ' + fechaHora(a.canal_sin_mensajes.desde) +
          ": se muestran las alertas que publicó antes y que todavía no vencieron. Puede haber cambios: " +
          '<a href="' + PAGINA_SMN + '" target="_blank" rel="noopener">alertas en smn.gob.ar</a>.</p>';
      } else if (a.canal_quieto) {
        // Canal quieto (pedido del Observatorio, 15/12/2026): entrega mensajes, pero ninguno nuevo desde hace más de 16 horas.
        cuerpo += '<p class="alertas-nota">El canal de datos del SMN no publica mensajes nuevos desde el ' + fechaHora(a.canal_quieto.ultimo_mensaje) +
          ", aunque el SMN renueva sus alertas a las 6 y a las 18: puede estar atrasado y haber cambios que todavía no llegaron. " +
          '<a href="' + PAGINA_SMN + '" target="_blank" rel="noopener">Alertas en smn.gob.ar</a>.</p>';
      }
    } else if (sinAlertasManual(a, ahora)) {
      // Sin alertas según el sitio del SMN, cargado a mano desde una captura de su página (pedido del Observatorio,
      // 15/12/2026). Vale hasta la emisión siguiente ("vence"); después vuelve a mandar el estado del canal.
      const m = a.sin_alertas_manual;
      resumen = '<h3 class="alertas-titulo">Sin alertas vigentes del SMN para el partido</h3>' +
        '<span class="alerta-dato">Según el sitio del SMN, emisión del ' + fechaHora(m.emision) + ". Datos extraídos a mano.</span>";
      cuerpo = '<p class="alerta-dato">Según el sitio del Servicio Meteorológico Nacional, emisión del ' + fechaHora(m.emision) +
        ", no hay alertas para el partido. Datos extraídos a mano. " +
        '<a href="' + PAGINA_SMN + '" target="_blank" rel="noopener">Ver las alertas en smn.gob.ar</a>.</p>';
    } else if (a.canal_quieto && !a.canal_sin_mensajes) {
      // Canal quieto sin alertas para el partido: no se puede afirmar que no las haya. Mismo cartel que el del canal vacío.
      resumen = '<h3 class="alertas-titulo alertas-sin-publicar">' + MOTOSIERRA + "Alertas del SMN sin actualizar</h3>" +
        '<span class="alerta-dato">El canal del SMN puede estar atrasado. Puede haber alertas vigentes: consultá smn.gob.ar.</span>';
      cuerpo = '<p class="alerta-dato">Desde el ' + fechaHora(a.canal_quieto.ultimo_mensaje) + " el canal de datos del Servicio Meteorológico " +
        "Nacional no publica mensajes nuevos para el país, aunque el SMN renueva sus alertas todos los días a las 6 y a las 18. " +
        "Por eso este sitio no puede confirmar que no haya alertas para el partido. " +
        '<a href="' + PAGINA_SMN + '" target="_blank" rel="noopener">Ver las alertas en smn.gob.ar</a>.</p>';
    } else if (a.canal_sin_mensajes) {
      // El canal del SMN no entrega mensajes: no se puede afirmar que no haya alertas (pedido del Observatorio, 08/12/2026).
      // Cartel con una motosierra (pedido del Observatorio, 10/12/2026: "agrega un cartel diciendo que no se publican las alertas
      // por fallos internos en la página del Servicio Meteorológico Nacional y ponele como un dibujito a una motosierra").
      resumen = '<h3 class="alertas-titulo alertas-sin-publicar">' + MOTOSIERRA + "Alertas del SMN sin publicar</h3>" +
        '<span class="alerta-dato">Por fallas internas del Servicio Meteorológico Nacional. Puede haber alertas vigentes: consultá smn.gob.ar.</span>';
      cuerpo = '<p class="alerta-dato">Desde el ' + fechaHora(a.canal_sin_mensajes.desde) + " el canal de datos del Servicio Meteorológico Nacional " +
        "no entrega ningún mensaje para el país, aunque su página muestra alertas. Por eso este sitio no las puede publicar ni puede " +
        'confirmar que no haya alertas para el partido. <a href="' + PAGINA_SMN + '" target="_blank" rel="noopener">Ver las alertas en smn.gob.ar</a>.</p>';
    } else {
      const u = s.ultima;
      resumen = '<h3 class="alertas-titulo">Sin alertas vigentes del SMN para el partido</h3>' +
        (u ? '<span class="alerta-dato">Última: ' + esc(nombre(u)) + ", emitida el " + fechaHora(u.x.enviado) + "</span>" : "");
      cuerpo = u
        ? '<p class="alerta-dato">Última alerta emitida: <strong>' + esc(nombre(u)) + "</strong>, " + esc(nivel(severidadMayor(u)).toLowerCase()) +
          ", emitida el " + fechaHora(u.x.enviado) + ", vigente del " + fechaHora(u.x.inicio) + " al " + fechaHora(u.x.fin) +
          ". " + enlaceXML(u, "Aviso original") + " (XML).</p>"
        : '<p class="alerta-dato">No hay alertas registradas desde el ' + esc((a.desde || "").split("-").reverse().join("-")) + ".</p>";
    }
    return '<details class="alertas-caja"' + (compacto ? "" : " open") + "><summary>" + resumen +
      '<span class="alertas-abrir" aria-hidden="true"></span></summary>' + cuerpo +
      (conexion === false ? '<p class="alertas-nota alertas-offline">Sin conexión: es la última copia guardada; puede haber alertas nuevas.</p>' : "") +
      '<p class="alertas-nota">El archivo se revisa cada 10 minutos. <a href="' + PAGINA_SMN + '" target="_blank" rel="noopener">Alertas en smn.gob.ar</a>. ' +
      "Fuente: Servicio Meteorológico Nacional, licencia CC BY 4.0.</p></details>";
  }

  /* Monta el bloque en "el" y lo refresca cada 10 minutos (y al recuperar la conexión).
   * Devuelve una promesa que se cumple con el primer dibujo; "alCambiar" se llama en cada dibujo posterior. */
  function montar(el, alCambiar) {
    let ultimo = null;
    function dibujar(a) {
      ultimo = a;
      // Si el lector ya lo abrió o cerró, se respeta al refrescar.
      const previo = el.querySelector("details.alertas-caja");
      const compacto = previo ? !previo.open : window.matchMedia("(max-width: 759px)").matches;
      el.innerHTML = bloque(a, Date.now(), navigator.onLine, compacto);
      el.hidden = false;
    }
    function refrescar() {
      return cargar().then(dibujar).catch(function () {
        if (ultimo) { dibujar(ultimo); return; }
        el.innerHTML = '<h3 class="alertas-titulo">Alertas del SMN</h3><p class="alerta-dato">No se pudo leer el archivo de alertas. ' +
          '<a href="' + PAGINA_SMN + '" target="_blank" rel="noopener">Ver las alertas en smn.gob.ar</a>.</p>';
        el.hidden = false;
      });
    }
    const primera = refrescar();
    const luego = function () { refrescar().then(function () { if (alCambiar) alCambiar(); }); };
    setInterval(luego, 10 * 60 * 1000);
    window.addEventListener("online", luego);
    window.addEventListener("offline", function () { if (ultimo) { dibujar(ultimo); if (alCambiar) alCambiar(); } });
    return primera;
  }

  window.AlertasSMN = { cargar: cargar, episodios: episodios, estado: estado, bloque: bloque, montar: montar,
                        fechaHora: fechaHora, fechaCorta: fechaCorta, esc: esc, nombre: nombre, severidadMayor: severidadMayor, nivel: nivel, chip: chip, periodo: periodo,
                        iconoEvento: iconoEvento , rotulo: rotulo };
})();
