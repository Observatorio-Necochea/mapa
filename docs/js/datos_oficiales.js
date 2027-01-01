/* Botón flotante "Datos oficiales abiertos" de seguridad-vial.html (pedido del Observatorio, 23/12/2026): solo Necochea.
 * Lee datos/snic_necochea.json (DATOS.md, sección 40), datos/robos_necochea.json (sección 42) y siniestros.json. */
(() => {
  "use strict";
  const DESDE = 2018; // el mismo tramo para las tres series: el archivo de robos empieza ese año
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const $ = (id) => document.getElementById(id);
  const panel = $("of-panel");
  if (!panel || !panel.showModal) { $("of-abrir").hidden = true; return; }
  const leer = (f) => fetch(`datos/${f}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  let listo = false;

  function serie(id, filas, texto) {
    const max = Math.max(1, ...filas.map((f) => f[1]));
    $(`of-${id}-n`).textContent = filas.reduce((t, f) => t + f[1], 0).toLocaleString("es-AR");
    $(`of-${id}-t`).textContent = texto;
    $(`of-${id}`).innerHTML = filas.map(([a, n, nota]) => `<div class="fila"><span>${a}${nota || ""}</span><div class="pista" aria-hidden="true"><span style="width:${(n / max * 100).toFixed(1)}%"></span></div><b>${n}</b></div>`).join("");
  }

  async function cargar() {
    if (listo) return;
    try {
      const [snic, robos, prensa] = await Promise.all([leer("snic_necochea.json"), leer("robos_necochea.json"), leer("siniestros.json")]);
      const anios = snic.serie.filter((s) => s.anio >= DESDE).sort((a, b) => a.anio - b.anio);
      const victimas = (codigo) => anios.flatMap((s) => { const d = s.delitos.find((x) => x.codigo === codigo); return d ? [[s.anio, d.victimas]] : []; });
      const hasta = anios[anios.length - 1].anio;
      serie("les", victimas("6"), `personas heridas entre ${DESDE} y ${hasta}`);
      serie("mue", victimas("3"), `personas fallecidas entre ${DESDE} y ${hasta}`);
      const [ra, rm] = robos.periodo.hasta.split("-");
      serie("rob", Object.keys(robos.anios).sort().map((a) => [a, robos.anios[a], a === ra && rm !== "12" ? ` (hasta ${MESES[rm - 1]})` : ""]), `denuncias entre ${robos.periodo.desde.slice(0, 4)} y ${MESES[rm - 1]} de ${ra}`);
      const con = prensa.siniestros.filter((s) => /^Sí/.test(s.intervencion || "")).length;
      $("of-prensa").textContent = `De los ${prensa.siniestros.length} siniestros de 2026 que relevamos hasta el ${prensa.periodo.hasta}, en ${con} la nota menciona una fiscalía o una causa penal; en los otros ${prensa.siniestros.length - con}, no.`;
      $("of-error").hidden = true;
      listo = true;
    } catch { $("of-error").hidden = false; }
  }

  $("of-abrir").addEventListener("click", () => { cargar(); panel.showModal(); panel.scrollTop = 0; });
  $("of-cerrar").addEventListener("click", () => panel.close());
  panel.addEventListener("click", (e) => { if (e.target === panel || e.target.closest("[data-of-cierra]")) panel.close(); });
})();
