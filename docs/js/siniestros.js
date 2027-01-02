/* Página "Datos sobre seguridad vial" (seguridad-vial.html). Nació como capa aparte dentro de la página de
 * seguridad (pedido del Observatorio, 15/12/2026: "Capa aparte") y desde el 16/12/2026 tiene página propia ("Cada
 * botón tiene que llevar a una página aparte, independiente"). Lee datos/siniestros.json
 * (scripts/armar_siniestros.py). No usa seguridad.js: sus propios filtros, gráficos, resumen ejecutivo y listado, y no
 * suma a los totales de hechos delictivos. */
(() => {
  "use strict";
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const POR_PAGINA = 30;
  const A_CONFIRMAR = "A confirmar";
  // Figura penal por el resultado informado (arts. 84 bis y 94 bis del Código Penal, Ley 27.347).
  const SIN_PENAL = "Sin heridos ni fallecidos informados";
  const penal = (s) => s.penal || "sin";
  const penalNombre = (k) => (k === "sin" ? SIN_PENAL : k);
  // Un color fijo por tipo de siniestro, con la misma paleta de la página. Los tipos chicos van en gris.
  const COLOR = {
    "Choque entre vehículos": 1, "Choque contra objeto fijo": 2, "Vuelco": 3,
    "Despiste o salida de la vía": 4, "Atropello de peatón": 5, "Caída de moto": 6,
  };
  const OTROS = "Otros y sin dato";
  const grupo = (t) => (COLOR[t] ? t : OTROS);
  const color = (t) => `c${COLOR[t] || 0}`;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mesTexto = (m) => { const [mm, aa] = String(m).split("-"); return `${MESES[+mm - 1] || m} de ${aa}`; };
  const mesCorto = (m) => MESES[+String(m).split("-")[0] - 1]?.slice(0, 3) || m;
  // Los registros con resguardo de identidad traen solo el mes ("MM-AAAA").
  const ordenFecha = (f) => { const p = String(f || "").split("-"), [d, m, a] = p.length === 2 ? ["00", ...p] : p; return (a || "0000") + (m || "00") + (d || "00"); };
  const contar = (arr, fn) => { const c = new Map(); for (const x of arr) for (const k of [].concat(fn(x))) if (k) c.set(k, (c.get(k) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const suma = (arr, k) => arr.reduce((t, s) => t + (s[k] || 0), 0);

  let D = { siniestros: [], periodo: { meses: [] } };
  // Resumen ejecutivo escrito de cada mes, con el enlace a su informe completo (datos/siniestros_resumenes.json).
  let RESUMENES = [];
  // El último mes es provisorio si los datos llegan hasta un día que no es el último del mes, o si el script lo deja
  // abierto porque todavía pueden salir notas (ULTIMO_MES_ABIERTO, scripts/armar_siniestros.py).
  const mesParcial = () => { if (D.periodo.abierto) return true; const [d, m, a] = String(D.periodo.hasta || "").split("-").map(Number); return Boolean(d) && new Date(a, m, 0).getDate() !== d; };
  let pagina = 1;

  const estado = () => ({
    penal: $("sf-penal").value, mes: $("sf-mes").value, tipo: $("sf-tipo").value,
    vehiculo: $("sf-vehiculo").value, ver: $("sf-estado").value === "ver", texto: norm($("sf-texto").value.trim()),
  });

  // "sin" deja afuera un filtro: cada gráfico muestra el reparto de su propia dimensión.
  function coincide(s, e, sin = "") {
    return (sin === "penal" || !e.penal || penal(s) === e.penal) && (!e.ver || s.verificado) && (sin === "mes" || !e.mes || s.mes === e.mes) &&
      (sin === "tipo" || !e.tipo || grupo(s.tipo) === e.tipo || s.tipo === e.tipo) &&
      (sin === "vehiculo" || !e.vehiculo || s.vehiculos.includes(e.vehiculo)) &&
      (!e.texto || [s.descripcion, s.tipo, s.localidad, s.zona, ...s.vehiculos, ...s.notas.flatMap((n) => [n.medio, n.titulo])].some((t) => norm(t).includes(e.texto)));
  }

  function barras(id, pares, filtro, colorDe, total) {
    const max = Math.max(1, ...pares.map((p) => p[1]));
    const activo = estado()[filtro];
    $(id).innerHTML = pares.length ? pares.map(([k, n]) => {
      const nombre = filtro === "penal" ? penalNombre(k) : k;
      const t = `${nombre}: ${plural(n, "siniestro", "siniestros")}${total ? ` (${Math.round(n / total * 100)}%)` : ""}. Tocá para filtrar.`;
      return `<div class="fila${activo === k ? " activa" : ""}${colorDe ? ` ${colorDe(k)}` : ""}"><button type="button" data-sf="${filtro}" data-sv="${esc(k)}" aria-pressed="${activo === k}" title="${esc(t)}">${esc(nombre)}</button><div class="pista" aria-hidden="true"><span style="width:${(n / max * 100).toFixed(1)}%"></span></div><b>${n}</b></div>`;
    }).join("") : '<p class="nota">Sin datos con estos filtros.</p>';
  }

  function graficoMeses(e) {
    const ss = D.siniestros.filter((s) => coincide(s, e, "mes"));
    const meses = D.periodo.meses;
    const max = Math.max(1, ...meses.map((m) => ss.filter((s) => s.mes === m).length));
    const capas = [...Object.keys(COLOR), OTROS].filter((c) => ss.some((s) => grupo(s.tipo) === c));
    $("sg-meses").classList.toggle("con-filtro", Boolean(e.mes));
    $("sg-meses-leyenda").innerHTML = capas.map((c) => `<span><i class="${color(c)}"></i>${esc(c)}</span>`).join("");
    const ultimo = meses[meses.length - 1];
    $("sg-meses").innerHTML = meses.map((m) => {
      const delMes = ss.filter((s) => s.mes === m);
      const n = delMes.length;
      const f = suma(delMes, "fallecidos");
      const parcial = m === ultimo && mesParcial() ? ` (hasta el ${D.periodo.hasta})` : "";
      const pisos = capas.map((c) => [c, delMes.filter((s) => grupo(s.tipo) === c).length]).filter(([, k]) => k)
        .map(([c, k]) => `<i class="${color(c)}" style="height:${(k / n * 100).toFixed(1)}%"></i>`).join("");
      const t = `${mesTexto(m)}${parcial}: ${plural(n, "siniestro", "siniestros")}${f ? `, ${plural(f, "persona fallecida", "personas fallecidas")}` : ""}. Tocá para filtrar.`;
      return `<button type="button" class="col${e.mes === m ? " activa" : ""}" data-sf="mes" data-sv="${esc(m)}" aria-pressed="${e.mes === m}" title="${esc(t)}" aria-label="${esc(t)}">
        <span class="n">${n}</span><span class="torre" style="height:${(n / max * 100).toFixed(1)}%">${pisos}</span><span class="rotulo">${esc(mesCorto(m))}${parcial ? "*" : ""}</span><span class="graves" aria-hidden="true"></span></button>`;
    }).join("");
    $("sg-parcial").hidden = !mesParcial();
    $("sg-parcial").textContent = mesParcial() ? `* ${mesTexto(ultimo).replace(/^./, (x) => x.toUpperCase())}, hasta el ${D.periodo.hasta}: dato provisorio, porque todavía pueden sumarse siniestros que se publiquen después.` : "";
  }

  function fechaHtml(s) {
    if (s.exacta) return `<b>${esc(s.fecha)}</b>`;
    const rango = s.desde && s.hasta && s.desde !== s.hasta ? `<small>entre ${esc(s.desde)} y ${esc(s.hasta)}</small>` : "";
    return `<b>${esc(s.fecha)}</b><small>aprox.</small>${rango}`;
  }

  const nota = (enlace, texto, titulo) => enlace
    ? `<button type="button" class="enlace" data-sv-enlace="${esc(enlace)}" title="${esc(titulo)}">${esc(texto)}</button>`
    : esc(texto);

  function abrir(enlace) {
    let url = "";
    try { url = new TextDecoder().decode(Uint8Array.from(atob(enlace), (c) => c.charCodeAt(0))); } catch { return; }
    if (/^https?:\/\//.test(url)) window.open(url, "_blank", "noopener,noreferrer");
  }

  // Resguardo de identidad (regla de CLAUDE.md, 23/12/2026): el registro cuenta en los totales y los gráficos, pero
  // no lleva relato, título, medio, enlace, localidad ni día (scripts/resguardo.py).
  const RESGUARDO = "Sin relato ni enlaces, para resguardar la identidad de las personas involucradas.";

  function siniestroHtml(s) {
    const chips = [];
    if (s.fallecidos) chips.push([`${plural(s.fallecidos, "persona fallecida", "personas fallecidas")}`, "fatal"]);
    if (s.heridos) chips.push([`${plural(s.heridos, "persona herida", "personas heridas")}${s.graves ? `, ${s.graves} de gravedad` : ""}`]);
    else if (s.heridos === 0 && !s.fallecidos) chips.push(["Sin heridos informados"]);
    if (!s.verificado) chips.push(["Una sola fuente", "borrador"]);
    if (s.fuga) chips.push(["Un conductor se fue del lugar"]);
    if (s.alcohol) chips.push(["Alcohol informado por la fuente"]);
    if (s.penal) chips.push([`${s.penal} (art. ${s.penal === "Homicidio culposo" ? "84" : "94"} bis del Código Penal)${s.penal_a_confirmar ? ", a confirmar" : ""}`, s.penal === "Homicidio culposo" ? "fatal" : ""]);
    if (s.intervencion && s.intervencion.startsWith("Sí")) chips.push(["Con fiscalía o causa penal informada"]);
    if (s.delitos.length) chips.push([`También en la base de delitos (${s.delitos.join(", ")})`]);
    const lugar = [s.partido === A_CONFIRMAR ? "Partido a confirmar" : s.partido,
      s.localidad && s.localidad !== s.partido ? s.localidad : null, s.zona && s.zona !== "Planta urbana" && s.zona !== "Sin dato" ? s.zona : null].filter(Boolean).join(", ");
    const vs = s.vehiculos.map((v, i) => (i ? v.toLowerCase() : v));
    const vehiculos = vs.length ? (vs.length > 1 ? `${vs.slice(0, -1).join(", ")} y ${vs[vs.length - 1]}` : vs[0]) : "Vehículos sin dato";
    return `<li class="hecho" id="${esc(s.id)}"><div class="cuando">${s.resguardo ? `<b>${esc(mesTexto(s.mes))}</b>` : fechaHtml(s)}</div><div>
      <p class="familia ${color(s.tipo)}"><i aria-hidden="true"></i>${esc(s.tipo === "Sin dato" ? "Tipo sin dato" : s.tipo)}</p>
      <h3>${esc(vehiculos)}</h3>
      <div class="lugar">${esc(lugar)}</div>
      <p>${esc(s.resguardo ? RESGUARDO : s.descripcion)}</p>
      ${chips.length ? `<ul class="chips">${chips.map(([t, c]) => `<li${c ? ` class="${c}"` : ""}>${esc(t)}</li>`).join("")}</ul>` : ""}
      ${s.notas.length ? `<ul class="fuentes">${s.notas.map((n) => `<li>${nota(n.enlace, n.titulo || n.medio, `Abrir la nota en ${n.medio} (otra pestaña)`)} <span class="meta">${esc(n.medio)}, ${esc(n.fecha)}${n.seguimiento ? ", seguimiento" : ""}</span></li>`).join("")}</ul>` : ""}
    </div></li>`;
  }

  function dibujar() {
    const e = estado();
    const ss = D.siniestros.filter((s) => coincide(s, e)).sort((a, b) => ordenFecha(b.fecha).localeCompare(ordenFecha(a.fecha)) || b.id.localeCompare(a.id));
    $("sv-total").textContent = ss.length;
    const dondeTxt = "en el partido de Necochea";
    const penalTxt = e.penal === "sin" ? ", sin heridos ni fallecidos informados" : e.penal ? `, con ${e.penal.toLowerCase()} por el resultado` : "";
    $("sv-total-texto").textContent = `${ss.length === 1 ? "siniestro vial" : "siniestros viales"} ${e.ver ? (ss.length === 1 ? "verificado" : "verificados") : (ss.length === 1 ? "publicado" : "publicados")} ${dondeTxt}${penalTxt}${e.mes ? `, ${mesTexto(e.mes)}` : ""}${e.tipo ? `, ${e.tipo.toLowerCase()}` : ""}${e.vehiculo ? `, con ${e.vehiculo.toLowerCase()}` : ""}${e.texto ? `, con "${$("sf-texto").value.trim()}"` : ""}`;
    const tipo = contar(ss, (s) => s.tipo).filter(([k]) => k !== "Sin dato")[0];
    const veh = contar(ss, (s) => [...new Set(s.vehiculos)])[0];
    $("sv-resumen").textContent = ss.length
      ? `${tipo ? `El tipo más frecuente es ${tipo[0].toLowerCase()} (${tipo[1]}). ` : ""}${veh ? `El vehículo que más aparece es ${veh[0].toLowerCase()} (en ${veh[1]}). ` : ""}Cada siniestro cuenta en un solo mes, el de su publicación.${mesParcial() ? ` El total es provisorio: todavía pueden salir notas sobre siniestros de ${mesTexto(D.periodo.meses[D.periodo.meses.length - 1])}.` : ""}`
      : "No hay siniestros con estos filtros.";

    graficoMeses(e);
    const porTipo = D.siniestros.filter((s) => coincide(s, e, "tipo"));
    const tipos = contar(porTipo, (s) => grupo(s.tipo));
    barras("sg-tipo", tipos, "tipo", color, porTipo.length);
    const porVeh = D.siniestros.filter((s) => coincide(s, e, "vehiculo"));
    barras("sg-vehiculo", contar(porVeh, (s) => [...new Set(s.vehiculos)]), "vehiculo", null, porVeh.length);
    const porPenal = D.siniestros.filter((s) => coincide(s, e, "penal"));
    const ordenPenal = ["Homicidio culposo", "Lesiones culposas", "sin"];
    barras("sg-penal", contar(porPenal, penal).sort((a, b) => ordenPenal.indexOf(a[0]) - ordenPenal.indexOf(b[0])), "penal", null, porPenal.length);

    // Con 1, los rótulos van en singular ("persona fallecida", "siniestro con...").
    const uno = (t) => t.replace(/^personas (\w+)as/, "persona $1a").replace(/ informadas$/, " informada").replace(/^siniestros /, "siniestro ");
    const ind = [
      [suma(ss, "heridos"), "personas heridas informadas"],
      [suma(ss, "fallecidos"), "personas fallecidas", "fatal"],
      [ss.filter((s) => s.penal === "Homicidio culposo").length, "siniestros con homicidio culposo por el resultado", "fatal"],
      [ss.filter((s) => s.penal === "Lesiones culposas").length, "siniestros con lesiones culposas por el resultado"],
      [ss.filter((s) => s.intervencion && s.intervencion.startsWith("Sí")).length, "con fiscalía o causa penal informada"],
      [ss.filter((s) => s.delitos.length).length, "también en la base de hechos delictivos"],
    ];
    $("sv-indicadores").innerHTML = ind.map(([n, t, c]) => `<div class="ind${c ? ` ${c}` : ""}"><strong>${n}</strong><span>${esc(n === 1 ? uno(t) : t)}</span></div>`).join("");

    const visibles = ss.slice(0, pagina * POR_PAGINA);
    $("sv-lista").innerHTML = visibles.map(siniestroHtml).join("");
    $("sv-vacio").hidden = ss.length > 0;
    $("sv-mas").hidden = ss.length <= visibles.length;
    $("sv-mas").textContent = `Ver más siniestros (quedan ${ss.length - visibles.length})`;

    const sel = D.siniestros.filter((s) => coincide(s, { ...e, ver: false }));
    const crit = new Map(contar(ss, (s) => s.criterio));
    $("sv-m-ver").textContent = `En la selección actual, ${sel.filter((s) => s.verificado).length} de ${sel.length} siniestros están verificados.`;
    $("sv-m-fechas").textContent = `En la selección actual: ${crit.get("Coincidencia de 2 o más medios independientes") || 0} fechas por coincidencia de medios, ${crit.get("Día explícito en una sola fuente") || 0} con el día dado por una sola fuente y ${ss.length - (crit.get("Coincidencia de 2 o más medios independientes") || 0) - (crit.get("Día explícito en una sola fuente") || 0)} aproximadas.`;
  }

  // Resumen ejecutivo del mes (decisión del Observatorio, 01/01/2027): el texto escrito y el enlace al informe completo,
  // si los hay, y debajo el resumen automático. Ese resumen (pedido del 16/12/2026) sale solo de estos datos, para
  // seguir mes a mes los siniestros publicados en el partido de Necochea (desde el 21/12/2026, solo el partido).
  function informe() {
    const meses = D.periodo.meses;
    const m = $("sv-i-mes").value;
    const i = meses.indexOf(m);
    const ultimo = meses[meses.length - 1];
    const parcial = m === ultimo && mesParcial();
    const previo = i > 0 ? meses[i - 1] : null;
    const delMes = (mm) => D.siniestros.filter((s) => s.mes === mm);
    const ss = delMes(m);
    const ant = previo ? delMes(previo) : null;
    const comparar = (n, a) => (a === null || parcial ? "" : n === a ? `, igual que en ${mesTexto(previo)}`
      : `, ${Math.abs(n - a)} ${n > a ? "más" : "menos"} que en ${mesTexto(previo)} (${a})`);
    const completos = meses.filter((mm) => !(mm === ultimo && mesParcial()));
    const totalCompletos = completos.reduce((t, mm) => t + delMes(mm).length, 0);
    const promedio = completos.length ? totalCompletos / completos.length : 0;
    const desdeMes = MESES[+String(meses[0]).split("-")[0] - 1] || "";
    const prom = promedio.toLocaleString("es-AR", { maximumFractionDigits: 1 });
    const enLista = (pares) => pares.map(([k, n]) => `${k.toLowerCase()} (${n})`).join(", ");
    const homicidio = ss.filter((s) => s.penal === "Homicidio culposo").length;
    const lesiones = ss.filter((s) => s.penal === "Lesiones culposas").length;
    const aConfirmar = ss.filter((s) => s.penal && s.penal_a_confirmar).length;
    const veh = contar(ss, (s) => [...new Set(s.vehiculos)]).slice(0, 4);
    const her = suma(ss, "heridos");
    const fall = suma(ss, "fallecidos");
    const fallAnt = ant ? suma(ant, "fallecidos") : null;
    const graves = suma(ss, "graves");
    const fiscalia = ss.filter((s) => s.intervencion && s.intervencion.startsWith("Sí")).length;
    const ver = ss.filter((s) => s.verificado).length;
    const datos = ss.length ? `
      <p>En ${esc(mesTexto(m))}${parcial ? ` (hasta el ${esc(D.periodo.hasta)}; dato provisorio, porque todavía pueden sumarse siniestros que se publiquen después)` : ""} la prensa publicó <strong>${plural(ss.length, "siniestro vial", "siniestros viales")}</strong> en el partido de Necochea${esc(comparar(ss.length, ant && ant.length))}. ${plural(ver, "está verificado", "están verificados")} por dos medios o más.</p>
      <ul>
        <li>Por tipo: ${esc(enLista(contar(ss, (s) => s.tipo)))}.</li>
        ${veh.length ? `<li>Vehículos que más aparecen: ${esc(enLista(veh))}. Un siniestro con varios vehículos cuenta en cada uno.</li>` : ""}
        <li>Personas heridas informadas: ${her}, en ${plural(ss.filter((s) => s.heridos).length, "siniestro", "siniestros")}${graves ? `; de ellas, ${graves} de gravedad` : ""}.</li>
        <li>Personas fallecidas: ${fall}${esc(comparar(fall, fallAnt))}.</li>
        <li>Por el resultado, ${plural(homicidio, "siniestro corresponde", "siniestros corresponden")} a homicidio culposo y ${lesiones} a lesiones culposas${aConfirmar ? `; en ${aConfirmar}, con un solo vehículo, queda a confirmar si hubo delito` : ""}.</li>
        <li>Con fiscalía o causa penal informada: ${fiscalia}. Con fuga del conductor: ${ss.filter((s) => s.fuga).length}. Con alcohol informado: ${ss.filter((s) => s.alcohol).length}.</li>
        <li>${parcial ? `Como referencia, el promedio de los meses completos desde ${desdeMes} es de ${prom} siniestros publicados por mes.` : `El promedio de los meses completos desde ${desdeMes} es de ${prom} siniestros publicados por mes; este mes quedó ${ss.length > promedio ? "por encima" : ss.length < promedio ? "por debajo" : "en el promedio"}.`}</li>
      </ul>
      <p class="meta">Resumen automático que sale de los datos de esta página, no de los de delitos. Son siniestros publicados, no todos los que ocurrieron: una diferencia entre meses puede deberse a cuánto se publicó.</p>`
      : `<p>En ${esc(mesTexto(m))} no hay siniestros viales publicados.</p>`;
    const r = RESUMENES.find((x) => x.mes === m);
    const anual = /^\d{4}$/.test(m); // año completo: sin datos automáticos, que son los gráficos de arriba
    $("sv-informe-cuerpo").innerHTML = r ? `
      <div class="resumen-mes">
        <h3>${anual ? `Año ${esc(m)}` : esc(mesTexto(m).replace(/^./, (x) => x.toUpperCase()))}</h3>
        <p class="resumen-entrada">${esc(r.entrada)}</p>
        <dl>${r.puntos.map((p) => `<div><dt>${esc(p.titulo)}</dt><dd>${esc(p.texto)}</dd></div>`).join("")}</dl>
        ${r.pdf ? `<p><a class="boton" href="${esc(r.pdf)}" target="_blank" rel="noopener">Leé el informe completo acá</a></p>
        <p class="meta">PDF${r.paginas ? `, ${plural(r.paginas, "página", "páginas")}` : ""}. Se abre en otra pestaña.</p>` : ""}
      </div>
      ${anual ? "" : `<details class="resumen-datos"><summary>Más datos de ${esc(mesTexto(m))}</summary>${datos}</details>`}`
      : `<p class="meta">Este mes todavía no tiene resumen escrito ni informe completo. Lo que sigue sale directamente de los datos.</p>${datos}`;
  }

  function redibujar() { pagina = 1; dibujar(); }

  function iniciar() {
    const meses = D.periodo.meses;
    // Del mes más nuevo al más viejo (pedido del Observatorio, 31/12/2026); el gráfico por mes sigue de enero a diciembre.
    $("sf-mes").innerHTML = '<option value="">Todos los meses</option>' + [...meses].reverse().map((m) => `<option value="${esc(m)}">${esc(mesTexto(m))}</option>`).join("");
    $("sf-tipo").innerHTML = '<option value="">Todos los tipos</option>' + contar(D.siniestros, (s) => grupo(s.tipo)).map(([t]) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
    $("sf-vehiculo").innerHTML = '<option value="">Todos los vehículos</option>' + contar(D.siniestros, (s) => [...new Set(s.vehiculos)]).map(([v]) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
    $("sv-hasta").textContent = D.periodo.hasta || "";
    if (D.periodo.desde) $("sv-desde").textContent = D.periodo.desde;
    // El resumen abre en el último mes completo; el mes en curso aparece marcado como parcial.
    const ultimo = meses[meses.length - 1];
    $("sv-i-mes").innerHTML = [...meses].reverse().map((m) => `<option value="${esc(m)}">${esc(mesTexto(m))}${m === ultimo && mesParcial() ? ` (hasta el ${esc(D.periodo.hasta)})` : ""}</option>`).join("");
    if (mesParcial() && meses.length > 1) $("sv-i-mes").value = meses[meses.length - 2];
    // Los años con resumen van arriba de la lista. Si el último año relevado está cerrado y tiene el suyo, abre ese.
    const anios = RESUMENES.map((x) => x.mes).filter((x) => /^\d{4}$/.test(x)).sort().reverse();
    $("sv-i-mes").insertAdjacentHTML("afterbegin", anios.map((a) => `<option value="${esc(a)}">año ${esc(a)} completo</option>`).join(""));
    if (!mesParcial() && anios.includes(ultimo.slice(-4)) && ultimo.startsWith("12")) $("sv-i-mes").value = ultimo.slice(-4);
    $("sv-i-mes").addEventListener("change", informe);
    informe();
    const conPenal = D.siniestros.filter((s) => s.penal);
    $("sv-m-penal").textContent = `En toda la base: ${conPenal.filter((s) => s.penal === "Homicidio culposo").length} con homicidio culposo y ${conPenal.filter((s) => s.penal === "Lesiones culposas").length} con lesiones culposas por el resultado; ${conPenal.filter((s) => s.penal_a_confirmar).length} de ellos quedan a confirmar.`;
    const conResguardo = D.resguardo?.notas || 0;
    const medios = contar(D.siniestros.flatMap((s) => s.notas), (n) => n.medio);
    if (D.generado) $("sv-pie").textContent = `Datos: relevamiento de notas de prensa del ${D.periodo.desde || ""} al ${D.periodo.hasta || ""}; actualizados el ${D.generado}. Solo fuentes públicas. Sitio en construcción.`;
    $("sv-m-fuentes").textContent = `Esta página usa ${D.siniestros.reduce((t, s) => t + s.notas.length, 0)} notas de ${medios.map(([m, n]) => `${m} (${n})`).join(", ")}.${conResguardo ? ` Otras ${conResguardo} no se enlazan, por la regla del resguardo.` : ""}`;

    $("sv-filtros").addEventListener("input", redibujar);
    $("sv-filtros").addEventListener("submit", (ev) => ev.preventDefault());
    $("sf-limpiar").addEventListener("click", () => {
      for (const id of ["sf-penal", "sf-mes", "sf-tipo", "sf-vehiculo", "sf-texto"]) $(id).value = "";
      $("sf-estado").value = "";
      redibujar();
    });
    $("sv-mas").addEventListener("click", () => { pagina++; dibujar(); });
    $("vial").addEventListener("click", (ev) => {
      const n = ev.target.closest("button[data-sv-enlace]");
      if (n) { abrir(n.dataset.svEnlace); return; }
      const b = ev.target.closest("[data-sf]");
      if (!b) return;
      const sel = $("sf-" + b.dataset.sf);
      sel.value = sel.value === b.dataset.sv ? "" : b.dataset.sv;
      redibujar();
    });
    dibujar();
    document.dispatchEvent(new Event("observatorio:contenido-listo")); // para js/ancla.js
  }

  Promise.all([
    fetch("datos/siniestros.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch("datos/siniestros_resumenes.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([datos, escritos]) => { D = datos; RESUMENES = escritos.resumenes || []; iniciar(); })
    .catch(() => { $("sv-resumen").textContent = "No se pudieron cargar los siniestros viales. Probá de nuevo con conexión."; });
})();
