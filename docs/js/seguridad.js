/* Sección "Datos públicos sobre la seguridad" (pedido del Observatorio, 15/12/2026).
 * Lee datos/seguridad.json (scripts/armar_seguridad.py) y, si existe, datos/seguridad_informes.json
 * con el texto escrito de cada informe mensual. Sin bibliotecas: los gráficos son HTML y CSS. */
(() => {
  "use strict";
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const ARMAS = ["Arma de fuego", "Arma blanca", "Arma impropia"];
  const POR_PAGINA = 40;
  const CAUSAS_POR_PAGINA = 12;
  const CATEGORIAS_VISIBLES = 10;
  // Un color fijo por categoría de hecho (bien jurídico, como en la IPP), siempre el mismo aunque cambien
  // los filtros. Las categorías chicas comparten el gris. El rosa no está: queda para los de mayor pena.
  const COLOR = {
    "Delitos contra la propiedad": 1, "Delitos contra la Administración Pública": 2,
    "Delitos contra la seguridad pública": 3, "Delitos contra la libertad": 4,
    "Delitos contra la integridad sexual": 5, "Delitos contra las personas": 6,
  };
  const OTRAS = "Otras categorías";
  const color = (bien) => `c${COLOR[bien] || 0}`;
  const grupoColor = (bien) => (COLOR[bien] ? bien : OTRAS);
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mesTexto = (m) => { const [mm, aa] = String(m).split("-"); return `${MESES[+mm - 1] || m} de ${aa}`; };
  const mesCorto = (m) => MESES[+String(m).split("-")[0] - 1]?.slice(0, 3) || m;
  // Los registros con resguardo de identidad traen solo el mes ("MM-AAAA").
  const ordenFecha = (f) => { const p = String(f || "").split("-"), [d, m, a] = p.length === 2 ? ["00", ...p] : p; return (a || "0000") + (m || "00") + (d || "00"); };
  const ordenMes = (m) => { const [mm, aa] = String(m).split("-"); return aa + mm; };
  const contar = (arr, fn) => { const c = new Map(); for (const x of arr) { const k = fn(x); if (k) c.set(k, (c.get(k) || 0) + 1); } return [...c].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  const quedan = (n) => `${n === 1 ? "queda" : "quedan"} ${n}`;
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const lista = (xs) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;

  let D = { hechos: [], novedades: [], categorias: [], periodo: { meses: [] } };
  let INFORMES = [];
  let paginaHechos = 1;
  let paginaCausas = 1;
  let todasCategorias = false;
  const TIPOS = new Map(); // categoría de hecho -> sus tipos presentes en los datos, en el orden del esquema

  // El menú de tipos depende de la categoría: sin categoría queda bloqueado.
  function armarTipos() {
    const g = $("f-grupo").value, sel = $("f-categoria"), antes = sel.value;
    const tipos = TIPOS.get(g) || [];
    sel.disabled = !g;
    sel.innerHTML = g ? '<option value="">Todos los tipos</option>' + tipos.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")
      : '<option value="">Elegí primero una categoría</option>';
    sel.value = tipos.includes(antes) ? antes : "";
  }

  const estado = () => ({
    ver: $("f-estado").value === "ver", partido: $("f-partido").value, mes: $("f-mes").value,
    grupo: $("f-grupo").value, categoria: $("f-categoria").value, grave: $("f-grave").checked, texto: norm($("f-texto").value.trim()),
  });

  // "sin" deja afuera un filtro: cada gráfico muestra el reparto de su propia dimensión.
  function coincide(h, e, sin = "") {
    return (!e.ver || h.verificado) && (sin === "partido" || !e.partido || h.partido === e.partido) &&
      (sin === "mes" || !e.mes || h.mes === e.mes) && (sin === "categoria" || !e.categoria || h.categoria === e.categoria) &&
      (sin === "grupo" || !e.grupo || h.bien === e.grupo) &&
      (!e.grave || h.mayor_pena) &&
      (!e.texto || [h.descripcion, h.bien, h.categoria, h.modalidad, h.localidad, h.calificacion, h.secundarios, ...h.fuentes.flatMap((f) => [f.medio, f.titulo])].some((t) => norm(t).includes(e.texto)));
  }

  function barras(id, pares, filtro, graves, colorDe) {
    const max = Math.max(1, ...pares.map((p) => p[1]));
    const activo = filtro ? estado()[filtro] : "";
    $(id).innerHTML = pares.length ? pares.map(([k, n]) => {
      const g = graves ? graves.get(k) || 0 : 0;
      const ancho = (x) => (x / max * 100).toFixed(1);
      const rotulo = filtro
        ? `<button type="button" data-f="${filtro}" data-v="${esc(k)}" aria-pressed="${activo === k}" title="${esc(`${k}: ${plural(n, "hecho", "hechos")}${g ? `, ${g} de mayor pena` : ""}. Tocá para filtrar.`)}">${esc(k)}</button>`
        : `<span>${esc(k)}</span>`;
      return `<div class="fila${activo === k ? " activa" : ""}${colorDe ? ` ${colorDe(k)}` : ""}">${rotulo}<div class="pista" aria-hidden="true">${g ? `<span class="rosa" style="width:${ancho(g)}%"></span>` : ""}<span style="width:${ancho(n - g)}%"></span></div><b>${n}</b></div>`;
    }).join("") : '<p class="nota">Sin datos con estos filtros.</p>';
  }

  // Torta (anillo) para repartos de pocas porciones. Cada porción y cada rótulo filtran al tocarlos.
  function torta(id, pares, filtro) {
    const total = pares.reduce((t, p) => t + p[1], 0);
    const activo = estado()[filtro];
    const r = 50, c = 2 * Math.PI * r;
    let acum = 0;
    const tajadas = pares.map(([k, n], i) => {
      const largo = total ? n / total * c : 0;
      const t = `<circle class="tajada t${i % 4}${activo && activo !== k ? " apagada" : ""}" cx="75" cy="75" r="${r}" data-f="${filtro}" data-v="${esc(k)}"
        stroke-dasharray="${largo.toFixed(2)} ${(c - largo).toFixed(2)}" stroke-dashoffset="${(-acum).toFixed(2)}" transform="rotate(-90 75 75)"><title>${esc(`${k}: ${n} (${total ? Math.round(n / total * 100) : 0}%)`)}</title></circle>`;
      acum += largo;
      return t;
    }).join("");
    $(id).innerHTML = total ? `<svg viewBox="0 0 150 150" role="img" aria-label="${esc(pares.map(([k, n]) => `${k} ${n}`).join(", "))}">${tajadas}
        <text x="75" y="80" font-size="24">${total}</text><text x="75" y="98" font-size="11" style="font-weight:600">${total === 1 ? "hecho" : "hechos"}</text></svg>
      <ul>${pares.map(([k, n], i) => `<li${activo === k ? ' class="activa"' : ""}><i class="t${i % 4}" aria-hidden="true"></i>
        <button type="button" data-f="${filtro}" data-v="${esc(k)}" aria-pressed="${activo === k}" title="Tocá para filtrar">${esc(k)}</button>
        <b>${n} <small>${Math.round(n / total * 100)}%</small></b></li>`).join("")}</ul>`
      : '<p class="nota">Sin datos con estos filtros.</p>';
  }

  function graficoMeses(e) {
    const hs = D.hechos.filter((h) => coincide(h, e, "mes"));
    const meses = D.periodo.meses;
    const max = Math.max(1, ...meses.map((m) => hs.filter((h) => h.mes === m).length));
    $("g-meses").classList.toggle("con-filtro", Boolean(e.mes));
    // Orden fijo de las capas: el de los colores, con las categorías chicas juntas arriba.
    const capas = [...Object.keys(COLOR), OTRAS].filter((c) => hs.some((h) => grupoColor(h.bien) === c));
    $("g-meses-leyenda").innerHTML = capas.map((c) => `<span><i class="${c === OTRAS ? "c0" : color(c)}"></i>${esc(c.replace(/^Delitos c/, "C"))}</span>`).join("") +
      '<span><b class="marca-rosa" aria-hidden="true">●</b>Hechos de mayor pena</span>';
    $("g-meses").innerHTML = meses.map((m) => {
      const delMes = hs.filter((h) => h.mes === m);
      const n = delMes.length;
      const g = delMes.filter((h) => h.mayor_pena).length;
      const pisos = capas.map((c) => [c, delMes.filter((h) => grupoColor(h.bien) === c).length]).filter(([, k]) => k)
        .map(([c, k]) => `<i class="${c === OTRAS ? "c0" : color(c)}" style="height:${(k / n * 100).toFixed(1)}%"></i>`).join("");
      return `<button type="button" class="col${e.mes === m ? " activa" : ""}" data-f="mes" data-v="${esc(m)}" aria-pressed="${e.mes === m}"
        title="${esc(`${mesTexto(m)}: ${plural(n, "hecho", "hechos")}, ${g} de mayor pena. Tocá para filtrar.`)}"
        aria-label="${esc(`${mesTexto(m)}: ${plural(n, "hecho", "hechos")}, ${g} de mayor pena`)}">
        <span class="n">${n}</span><span class="torre" style="height:${(n / max * 100).toFixed(1)}%">${pisos}</span><span class="rotulo">${esc(mesCorto(m))}${D.periodo.parcial && D.periodo.parcial.mes === m ? "*" : ""}</span>${g ? `<span class="graves" aria-hidden="true">● ${g}</span>` : '<span class="graves" aria-hidden="true"></span>'}</button>`;
    }).join("");
  }

  function fechaHecho(h) {
    if (h.exacta) return `<b>${esc(h.fecha)}</b>`;
    const rango = h.desde && h.hasta && h.desde !== h.hasta ? `<small>entre ${esc(h.desde)} y ${esc(h.hasta)}</small>`
      : !h.desde && h.hasta ? `<small>a más tardar ${esc(h.hasta)}</small>` : "";
    return `<b>${esc(h.fecha)}</b><small>aprox.</small>${rango}`;
  }

  // La dirección de cada nota viaja codificada ("enlace") y no se muestra: muchas llevan el nombre de una
  // persona o un domicilio (decisión del Observatorio, 15/12/2026). Se abre al tocar el título o el medio.
  const nota = (enlace, texto, titulo) => enlace
    ? `<button type="button" class="enlace" data-enlace="${esc(enlace)}" title="${esc(titulo)}">${esc(texto)}</button>`
    : esc(texto);

  function abrir(enlace) {
    let url = "";
    try { url = new TextDecoder().decode(Uint8Array.from(atob(enlace), (c) => c.charCodeAt(0))); } catch { return; }
    if (/^https?:\/\//.test(url)) window.open(url, "_blank", "noopener,noreferrer");
  }

  function fuentesHtml(fs) {
    return `<ul class="fuentes">${fs.map((f) => `<li>${nota(f.enlace, f.titulo || f.medio, `Abrir la nota en ${f.medio} (otra pestaña)`)} <span class="meta">${esc(f.medio)}, ${esc(f.fecha)}</span></li>`).join("")}</ul>`;
  }

  // Resguardo de identidad (decisión del Observatorio, 23/12/2026; Ley 26.061, art. 22): con víctimas menores de
  // edad el registro cuenta en los gráficos, pero no lleva relato, título, medio ni enlace (scripts/resguardo.py).
  const RESGUARDO = {
    menor: "Sin relato ni enlaces, para resguardar la identidad de una víctima menor de edad.",
    reserva: "Sin relato ni enlaces, para resguardar la identidad de las personas involucradas.",
  };

  function hechoHtml(h, series, ligadas) {
    if (h.resguardo) return `<li class="hecho${h.mayor_pena ? " grave" : ""}" id="${esc(h.id)}"><div class="cuando"><b>${esc(mesTexto(h.mes))}</b></div><div>
      <p class="familia ${color(h.bien)}"><i aria-hidden="true"></i>${esc(h.bien)}</p>
      <h3>${esc(h.categoria)}</h3>
      <div class="lugar">${esc(h.partido)}</div>
      <p>${RESGUARDO[h.resguardo] || RESGUARDO.reserva}</p>
      ${h.mayor_pena ? `<ul class="chips"><li class="grave">${esc(`Mayor pena: ${h.mayor_pena}`)}</li></ul>` : ""}
    </div></li>`;
    const chips = [];
    if (h.mayor_pena) chips.push([`Mayor pena: ${h.mayor_pena}`, "grave"]);
    if (!h.verificado) chips.push(["Una sola fuente o datos por completar", "borrador"]);
    if (h.modalidad && !["Otra", "Sin dato"].includes(h.modalidad)) chips.push([h.modalidad]);
    if (h.grado === "Tentado") chips.push(["Tentativa"]);
    if (ARMAS.includes(h.arma)) chips.push([h.arma]);
    if (h.genero === "Sí") chips.push(["Violencia de género"]);
    if (h.robo_prensa === "Sí") chips.push(["La prensa lo llamó robo; sin fuerza ni violencia descripta, cuenta como hurto"]);
    if (h.estado_procesal && h.estado_procesal !== "Sin dato") chips.push([h.estado_procesal]);
    if (h.serie) chips.push([`Episodio con ${plural(series.get(h.serie) || 1, "hecho", "hechos")}`]);
    if (h.fuero && h.fuero !== "Penal provincial (mayores)") chips.push([h.fuero]);
    const lugar = [h.partido, h.localidad && h.localidad !== h.partido && h.localidad !== "Sin precisar" ? h.localidad : null].filter(Boolean).join(", ");
    return `<li class="hecho${h.mayor_pena ? " grave" : ""}" id="${esc(h.id)}"><div class="cuando">${fechaHecho(h)}</div><div>
      <p class="familia ${color(h.bien)}"><i aria-hidden="true"></i>${esc(h.bien)}</p>
      <h3>${esc(h.categoria)}</h3>
      <div class="lugar">${esc(lugar)}${h.ufi ? ` · ${esc(h.ufi)}` : ""}</div>
      <p>${esc(h.descripcion)}</p>
      ${h.secundarios ? `<p class="meta">También: ${esc(h.secundarios)}</p>` : ""}
      ${chips.length ? `<ul class="chips">${chips.map(([t, c]) => `<li${c ? ` class="${c}"` : ""}>${esc(t)}</li>`).join("")}</ul>` : ""}
      ${fuentesHtml(h.fuentes)}
      ${ligadas.length ? `<p class="meta">Novedades de la causa: ${ligadas.map((n) => `<a href="#${esc(n.caso_id)}">${esc(n.fecha)}, ${esc(n.medio)}</a>`).join("; ")}</p>` : ""}
    </div></li>`;
  }

  function causas(e) {
    const ns = D.novedades.filter((n) => (!e.partido || n.partido === e.partido) &&
      (!e.texto || [n.caso, n.titulo, n.informa, n.medio].some((t) => norm(t).includes(e.texto))));
    const g = new Map();
    for (const n of ns) { const k = n.caso_id || n.id; if (!g.has(k)) g.set(k, []); g.get(k).push(n); }
    let grupos = [...g.values()].map((v) => v.sort((a, b) => ordenFecha(b.fecha).localeCompare(ordenFecha(a.fecha))));
    if (e.grave) grupos = grupos.filter((v) => v.some((n) => n.mayor_pena));
    return grupos.sort((a, b) => ordenFecha(b[0].fecha).localeCompare(ordenFecha(a[0].fecha)));
  }

  function causaHtml(v) {
    const hecho = v.map((n) => n.id_hecho).find((i) => i && D.hechos.some((h) => h.id === i));
    const grave = v.map((n) => n.mayor_pena).find(Boolean);
    if (v[0].resguardo) {
      const ms = [...new Set(v.map((n) => n.fecha))].sort((a, b) => ordenMes(a).localeCompare(ordenMes(b)));
      const cuando = ms.length > 1 ? `entre ${mesTexto(ms[0]).replace(/ de \d+$/, "")} y ${mesTexto(ms[ms.length - 1])}` : `en ${mesTexto(ms[0])}`;
      return `<article class="caso${grave ? " grave" : ""}" id="${esc(v[0].caso_id)}"><h3>${esc(v[0].caso)}</h3>
      <p class="meta">${esc(v[0].partido)} · ${plural(v.length, "nota", "notas")} ${esc(cuando)}</p>
      ${grave ? `<ul class="chips"><li class="grave">${esc(`Mayor pena: ${grave}`)}</li></ul>` : ""}
      <p><strong>${esc(v[0].estado)}.</strong></p>
      <p class="meta">${RESGUARDO[v[0].resguardo] || RESGUARDO.reserva}</p></article>`;
    }
    return `<article class="caso${grave ? " grave" : ""}" id="${esc(v[0].caso_id)}"><h3>${esc(v[0].caso)}</h3>
      <p class="meta">${esc(v[0].partido)}${hecho ? ` · <a href="#${esc(hecho)}">ver el hecho</a>` : ""} · ${plural(v.length, "nota", "notas")}</p>
      ${grave ? `<ul class="chips"><li class="grave">${esc(`Mayor pena: ${grave}`)}</li></ul>` : ""}
      <ol>${v.map((n) => `<li>
        <div class="meta">${esc(n.fecha)} · ${nota(n.enlace, n.medio, `Abrir la nota en ${n.medio} (otra pestaña)`)}</div>
        <p><strong>${esc(n.titulo)}</strong></p>
        <p>${esc(n.informa)}</p>
        ${n.estado || n.ufi ? `<p class="meta">${esc([n.estado, n.ufi].filter(Boolean).join(" · "))}</p>` : ""}
      </li>`).join("")}</ol></article>`;
  }

  function informe() {
    const m = $("i-mes").value;
    const i = D.periodo.meses.indexOf(m);
    const previo = i > 0 ? D.periodo.meses[i - 1] : null;
    const hs = D.hechos.filter((h) => h.verificado && h.mes === m);
    const ant = previo ? D.hechos.filter((h) => h.verificado && h.mes === previo).length : null;
    const partidos = contar(hs, (h) => h.partido).map(([p, n]) => `${p} ${n}`);
    const tipos = contar(hs, (h) => h.categoria).slice(0, 3).map(([c, n]) => `${c} (${n})`);
    const graves = hs.filter((h) => h.mayor_pena);
    const tiposGraves = contar(graves, (h) => h.mayor_pena.replace(/ \(.*\)$/, "").toLowerCase()).map(([c, n]) => `${c} (${n})`);
    const notas = D.novedades.filter((n) => String(n.fecha).slice(-7) === m);
    const casos = new Set(notas.map((n) => n.caso_id || n.id));
    const esParcial = D.periodo.parcial && D.periodo.parcial.mes === m;
    const dif = esParcial ? `, contados hasta el ${D.periodo.parcial.hasta}; todavía pueden sumarse hechos que se publiquen después` : ant === null ? "" : hs.length === ant ? `, la misma cantidad que en ${mesTexto(previo)}`
      : `, ${Math.abs(hs.length - ant)} ${hs.length > ant ? "más" : "menos"} que en ${mesTexto(previo)} (${ant})`;
    const escrito = INFORMES.find((x) => x.mes === m);
    const parrafos = escrito && escrito.parrafos && escrito.parrafos.length ? escrito.parrafos : null;
    const audio = escrito && escrito.audio ? `<div class="informe-audio">
        <button type="button" id="i-oir" aria-controls="i-audio">Oír el informe</button>
        <span class="meta">${esc(escrito.audio_titulo || `Informe de ${mesTexto(m)}`)}${escrito.duracion ? `, ${esc(escrito.duracion)}` : ""}.</span>
        <audio id="i-audio" controls preload="none" hidden src="${esc(escrito.audio)}"></audio>
      </div>` : "";
    $("informe-cuerpo").innerHTML = `${audio}
      ${parrafos ? `<div class="informe-texto">${parrafos.map((p) => `<p>${esc(p)}</p>`).join("")}${escrito.fecha ? `<p class="meta">Informe escrito el ${esc(escrito.fecha)}.</p>` : ""}</div>`
        : `<p class="meta">Informe preliminar de ${esc(mesTexto(m))}. Este resumen sale directamente de los datos verificados.</p>`}
      <p>En ${esc(mesTexto(m))} la base reúne <strong>${plural(hs.length, "hecho verificado", "hechos verificados")}</strong>${partidos.length ? ` (${esc(lista(partidos))})` : ""}${esc(dif)}.</p>
      <ul>
        ${hs.length ? `<li>Por categoría: ${esc(lista(contar(hs, (h) => h.bien).map(([c, n]) => `${c.replace(/^Delitos c/, "c").replace(/^./, (x) => x.toLowerCase())} (${n})`)))}.</li>` : ""}
        ${tipos.length ? `<li>Los tipos más frecuentes: ${esc(lista(tipos))}.</li>` : ""}
        <li>De mayor pena en el Código Penal: ${graves.length}${tiposGraves.length ? ` (${esc(lista(tiposGraves))})` : ""}.</li>
        <li>Con al menos una persona aprehendida: ${hs.filter((h) => (h.aprehendidos || 0) > 0).length}. Con algún arma: ${hs.filter((h) => ARMAS.includes(h.arma)).length}. En contexto de violencia de género: ${hs.filter((h) => h.genero === "Sí").length}.</li>
        <li>Novedades de causas publicadas en el mes: ${plural(notas.length, "nota", "notas")} sobre ${plural(casos.size, "causa", "causas")}.</li>
      </ul>
      <p class="meta">Son hechos publicados, no todos los que ocurrieron (ver la metodología). Una diferencia entre meses puede deberse a cuánto se publicó.</p>`;
    const oir = $("i-oir");
    if (oir) oir.addEventListener("click", () => {
      const a = $("i-audio");
      a.hidden = false;
      oir.hidden = true;
      a.play().catch(() => {});
    });
  }

  function dibujar() {
    const e = estado();
    const hs = D.hechos.filter((h) => coincide(h, e)).sort((a, b) => ordenFecha(b.fecha).localeCompare(ordenFecha(a.fecha)) || b.id.localeCompare(a.id));
    $("total").textContent = hs.length;
    $("total-texto").textContent = `${hs.length === 1 ? "hecho" : "hechos"} ${e.ver ? "verificado" : "publicado"}${hs.length === 1 ? "" : "s"} en ${e.partido || "los tres partidos"}${e.mes ? `, ${mesTexto(e.mes)}` : ""}${e.categoria ? `, ${e.categoria}` : e.grupo ? `, ${e.grupo.replace(/^D/, "d")}` : ""}${e.grave ? ", solo los de mayor pena" : ""}${e.texto ? `, con "${$("f-texto").value.trim()}"` : ""}`;
    const top = contar(hs, (h) => h.categoria)[0];
    const topGrupo = contar(hs, (h) => h.bien)[0];
    const graves = hs.filter((h) => h.mayor_pena).length;
    $("resumen").textContent = hs.length
      ? `${e.grupo ? "" : `La categoría con más hechos es ${topGrupo[0].replace(/^D/, "d")} (${topGrupo[1]}). `}El tipo más frecuente es ${top[0]} (${top[1]}). ${plural(graves, "hecho es", "hechos son")} de los de mayor pena en el Código Penal. Cada hecho cuenta en un solo mes.`
      : "No hay hechos con estos filtros.";

    graficoMeses(e);
    const gravesPor = (arr, fn) => new Map(contar(arr.filter((h) => h.mayor_pena), fn));
    // Sin categoría elegida, el gráfico muestra las categorías; con una elegida, sus tipos de hecho.
    if (!e.grupo) {
      const base = D.hechos.filter((h) => coincide(h, e, "grupo"));
      $("g-categoria-titulo").textContent = "Por categoría de hecho";
      $("g-categoria-volver").hidden = true;
      barras("g-categoria", contar(base, (h) => h.bien), "grupo", gravesPor(base, (h) => h.bien), color);
      $("g-categoria-mas").hidden = true;
    } else {
      const base = D.hechos.filter((h) => coincide(h, e, "categoria"));
      const cats = contar(base, (h) => h.categoria);
      $("g-categoria-titulo").textContent = `Tipos de hecho: ${e.grupo.replace(/^Delitos c/, "c")}`;
      $("g-categoria-volver").hidden = false;
      barras("g-categoria", todasCategorias ? cats : cats.slice(0, CATEGORIAS_VISIBLES), "categoria", gravesPor(base, (h) => h.categoria), () => color(e.grupo));
      $("g-categoria-mas").hidden = cats.length <= CATEGORIAS_VISIBLES;
      $("g-categoria-mas").textContent = todasCategorias ? "Ver solo los más frecuentes" : `Ver los ${cats.length} tipos`;
    }
    const porPartido = D.hechos.filter((h) => coincide(h, e, "partido"));
    torta("g-partido", contar(porPartido, (h) => h.partido), "partido");
    barras("g-modalidad", contar(hs, (h) => h.modalidad).filter(([k]) => k !== "Sin dato").slice(0, 8), null, gravesPor(hs, (h) => h.modalidad));

    const dicenRobo = hs.filter((h) => h.robo_prensa === "Sí" || h.robo_prensa === "No");
    const sinConf = hs.filter((h) => h.robo_prensa === "Sí").length;
    const ind = [
      [graves, "de mayor pena en el Código Penal", "rosa"],
      [hs.filter((h) => (h.aprehendidos || 0) > 0).length, "con al menos una persona aprehendida"],
      [hs.filter((h) => ARMAS.includes(h.arma)).length, "con algún arma (de fuego, blanca o impropia)"],
      [hs.filter((h) => h.genero === "Sí").length, "en contexto de violencia de género"],
      [hs.filter((h) => h.grado === "Tentado").length, "en grado de tentativa"],
    ];
    $("indicadores").innerHTML = ind.map(([n, t, c]) => `<div class="ind${c ? ` ${c}` : ""}"><strong>${n}</strong><span>${esc(t)}</span></div>`).join("");

    const series = new Map(contar(D.hechos, (h) => h.serie));
    const visibles = hs.slice(0, paginaHechos * POR_PAGINA);
    $("lista").innerHTML = visibles.map((h) => hechoHtml(h, series, D.novedades.filter((n) => n.id_hecho === h.id))).join("");
    $("vacio").hidden = hs.length > 0;
    $("lista-mas").hidden = hs.length <= visibles.length;
    $("lista-mas").textContent = `Ver más hechos (${quedan(hs.length - visibles.length)})`;

    const cs = causas(e);
    $("novedades-lista").innerHTML = cs.length ? cs.slice(0, paginaCausas * CAUSAS_POR_PAGINA).map(causaHtml).join("") : '<p class="vacio">Ninguna novedad coincide con estos filtros.</p>';
    $("causas-mas").hidden = cs.length <= paginaCausas * CAUSAS_POR_PAGINA;
    $("causas-mas").textContent = `Ver más causas (${quedan(cs.length - paginaCausas * CAUSAS_POR_PAGINA)})`;

    const enSel = D.hechos.filter((h) => coincide(h, { ...e, ver: false }));
    const crit = new Map(contar(hs, (h) => h.criterio));
    const verSel = enSel.filter((h) => h.verificado).length;
    $("m-ver").textContent = `En la selección actual, ${verSel} de ${plural(enSel.length, "hecho", "hechos")} ${verSel === 1 || enSel.length === 1 ? "está verificado" : "están verificados"}.`;
    $("m-robo").textContent = `En la selección actual, ${sinConf} de ${dicenRobo.length === 1 ? "1 hecho" : `los ${dicenRobo.length} hechos`} que la prensa llamó robo ${sinConf === 1 || dicenRobo.length === 1 ? "no describe fuerza ni violencia y se cuenta" : "no describen fuerza ni violencia y se cuentan"} como hurto.`;
    $("m-fechas").textContent = `En la selección actual: ${plural(crit.get("Coincidencia de 2 o más medios independientes") || 0, "fecha", "fechas")} por coincidencia de medios independientes, ${crit.get("Coincidencia posiblemente del mismo parte") || 0} con coincidencia que puede venir del mismo parte, ${crit.get("Día explícito en una sola fuente") || 0} con el día dado por una sola fuente y ${crit.get("Rango desde-hasta") || 0} por rango.`;
  }

  function redibujar() { paginaHechos = 1; paginaCausas = 1; dibujar(); }

  function iniciar() {
    const meses = D.periodo.meses;
    const opcion = (m) => `<option value="${esc(m)}">${esc(mesTexto(m))}</option>`;
    // Los dos desplegables van del mes más reciente al más antiguo; el gráfico sigue en orden cronológico.
    const recientes = [...meses].reverse().map(opcion).join("");
    $("f-mes").innerHTML = '<option value="">Todos los meses</option>' + recientes;
    $("i-mes").innerHTML = recientes;
    const parcial = D.periodo.parcial;
    $("periodo").textContent = meses.length ? `${mesTexto(meses[0]).replace(/ de \d+$/, "")} a ${mesTexto(meses[meses.length - 1])}` +
      (parcial ? ` (${MESES[+parcial.mes.split("-")[0] - 1]} leído hasta el ${parcial.hasta})` : "") : "";
    $("periodo").innerHTML = $("periodo").innerHTML.replace(/\d{2}-\d{2}-\d{4}/, '<span class="fecha">$&</span>');
    $("periodo-causas").textContent = D.periodo.desde && D.periodo.hasta ? `entre el ${D.periodo.desde} y el ${D.periodo.hasta}` : "";
    if (parcial) {
      $("g-meses-parcial").hidden = false;
      $("g-meses-parcial").textContent = `${mesTexto(parcial.mes).replace(/^./, (x) => x.toUpperCase())} está abierto: el relevamiento llega hasta el ${parcial.hasta} y todavía pueden sumarse hechos que se publiquen después.`;
    }
    const presentes = new Map(contar(D.hechos, (h) => h.categoria));
    for (const c of D.categorias) if (presentes.has(c.categoria)) { if (!TIPOS.has(c.bien)) TIPOS.set(c.bien, []); TIPOS.get(c.bien).push(c.categoria); }
    $("f-grupo").innerHTML += [...TIPOS.keys()].map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join("");
    armarTipos();

    // Las notas con resguardo no dicen de qué medio son, pero suman al total de cada medio.
    const aparte = D.resguardo || { notas_hechos: 0, medios: {} };
    const cuenta = new Map(contar([...D.hechos.flatMap((h) => h.fuentes), ...D.novedades], (f) => f.medio));
    for (const [m, n] of Object.entries(aparte.medios)) cuenta.set(m, (cuenta.get(m) || 0) + n);
    const medios = [...cuenta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    $("m-fuentes").textContent = `La base usa ${D.hechos.reduce((s, h) => s + h.fuentes.length, aparte.notas_hechos)} notas sobre hechos y ${D.novedades.length} sobre novedades de causas, de ${lista(medios.map(([m, n]) => `${m} (${n})`))}.`;
    const total = D.hechos.reduce((s, h) => s + h.fuentes.length, aparte.notas_hechos) + D.novedades.length;
    const sinEnlace = aparte.notas_hechos + D.novedades.filter((n) => n.resguardo).length;
    $("m-resguardo").textContent = `Hoy alcanza a ${sinEnlace} de las ${total} notas (${(sinEnlace / total * 100).toFixed(1).replace(".", ",")}%).`;
    $("pie").textContent = `Datos: relevamiento de prensa y novedades judiciales públicas, ${$("periodo").textContent}; actualizados el ${D.generado || ""}. Solo fuentes públicas. Sitio en construcción.`;

    $("filtros").addEventListener("input", (ev) => { if (ev.target.id === "f-grupo") { todasCategorias = false; armarTipos(); } redibujar(); });
    $("filtros").addEventListener("submit", (ev) => ev.preventDefault());
    $("f-limpiar").addEventListener("click", () => {
      $("f-estado").value = "ver"; $("f-partido").value = ""; $("f-grupo").value = ""; armarTipos(); $("f-texto").value = ""; $("f-mes").value = ""; $("f-grave").checked = false;
      redibujar();
    });
    $("i-mes").addEventListener("change", informe);
    $("lista-mas").addEventListener("click", () => { paginaHechos++; dibujar(); });
    $("causas-mas").addEventListener("click", () => { paginaCausas++; dibujar(); });
    $("g-categoria-mas").addEventListener("click", () => { todasCategorias = !todasCategorias; dibujar(); });
    $("g-categoria-volver").addEventListener("click", () => { $("f-grupo").value = ""; todasCategorias = false; armarTipos(); redibujar(); });
    document.addEventListener("click", (ev) => {
      const e = ev.target.closest("button[data-enlace]");
      if (e) { abrir(e.dataset.enlace); return; }
      const b = ev.target.closest("[data-f]");
      if (!b) return;
      const sel = $("f-" + b.dataset.f);
      sel.value = sel.value === b.dataset.v ? "" : b.dataset.v;
      if (b.dataset.f === "grupo") { todasCategorias = false; armarTipos(); }
      redibujar();
    });
    dibujar();
    informe();
    document.dispatchEvent(new Event("observatorio:contenido-listo")); // para js/ancla.js
  }

  Promise.all([
    fetch("datos/seguridad.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch("datos/seguridad_informes.json").then((r) => (r.ok ? r.json() : { informes: [] })).catch(() => ({ informes: [] })),
  ]).then(([datos, informes]) => {
    D = datos;
    INFORMES = informes.informes || [];
    iniciar();
  }).catch(() => {
    $("resumen").textContent = "No se pudieron cargar los datos. Probá de nuevo con conexión.";
  });
})();
