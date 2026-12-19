/* Robos de vehículos (DNRPA): navegación por botones, sin menús desplegables.
 * Datos: docs/datos/robos_vehiculos.json, armado por scripts/armar_robos.py.
 * Cada botón muestra cuántas denuncias hay con los demás filtros que el visitante ya eligió. */
(function () {
  "use strict";

  var D = null;
  var estado = { anio: null, mes: null, grupo: null, marca: null, modelo: null };
  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var MESES_BOTON = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  var nf = new Intl.NumberFormat("es-AR");
  var NOTA_MODELO = "";

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs, texto) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }

  function porcentaje(n, total) {
    if (!total) return "0 %";
    var p = 100 * n / total;
    if (p > 0 && p < 0.1) return "menos de 0,1 %";
    return p.toLocaleString("es-AR", { maximumFractionDigits: 1 }) + " %";
  }

  function preparar(datos) {
    datos.F = datos.filas.map(function (r) {
      var ym = datos.meses[r[0]].split("-");
      return { a: Number(ym[0]), mm: Number(ym[1]), g: r[1], mo: r[2], marca: datos.modelos[r[2]].marca, n: r[3] };
    });
    datos.anios = [];
    datos.disponible = {};
    datos.meses.forEach(function (ym) {
      var a = Number(ym.slice(0, 4));
      if (datos.anios.indexOf(a) < 0) datos.anios.push(a);
      datos.disponible[ym] = true;
    });
    return datos;
  }

  // Un filtro se deja afuera al calcular su propio nivel: así cada grupo de botones muestra todas sus opciones.
  function pasa(f, excepto) {
    if (excepto !== "anio" && estado.anio !== null && f.a !== estado.anio) return false;
    if (excepto !== "mes" && estado.mes !== null && f.mm !== estado.mes) return false;
    if (excepto !== "grupo" && estado.grupo !== null && f.g !== estado.grupo) return false;
    if (excepto !== "marca" && estado.marca !== null && f.marca !== estado.marca) return false;
    if (excepto !== "modelo" && estado.modelo !== null && f.mo !== estado.modelo) return false;
    return true;
  }

  function sumar(excepto, clave) {
    var mapa = new Map();
    D.F.forEach(function (f) {
      if (!pasa(f, excepto)) return;
      var k = clave(f);
      mapa.set(k, (mapa.get(k) || 0) + f.n);
    });
    return mapa;
  }

  function totalCon(excepto) {
    var t = 0;
    D.F.forEach(function (f) { if (pasa(f, excepto)) t += f.n; });
    return t;
  }

  function boton(etiqueta, cuenta, proporcion, activa, deshabilitado, datos) {
    var b = el("button", { type: "button", "aria-pressed": activa ? "true" : "false", style: "--p:" + proporcion.toFixed(3) });
    Object.keys(datos).forEach(function (k) { b.setAttribute(k, datos[k]); });
    if (deshabilitado) b.disabled = true;
    b.appendChild(el("span", { class: "cn" }, etiqueta));
    b.appendChild(el("span", { class: "cc" }, cuenta));
    return b;
  }

  function filaBarra(nombre, n, total, maximo, activa, datos) {
    var li = el("li", { class: activa ? "activa" : "" });
    var b = el("button", { type: "button", "aria-pressed": activa ? "true" : "false" }, nombre);
    Object.keys(datos).forEach(function (k) { b.setAttribute(k, datos[k]); });
    li.appendChild(b);
    var pista = el("span", { class: "pista", "aria-hidden": "true" });
    pista.appendChild(el("span", { style: "width:" + (maximo ? (100 * n / maximo).toFixed(2) : 0) + "%" }));
    li.appendChild(pista);
    var celda = el("b", {}, nf.format(n));
    celda.appendChild(el("small", {}, porcentaje(n, total)));
    li.appendChild(celda);
    return li;
  }

  function renderAnio() {
    var tot = sumar("anio", function (f) { return f.a; });
    var max = 0;
    D.anios.forEach(function (a) { max = Math.max(max, tot.get(a) || 0); });
    var cont = $("b-anio");
    cont.textContent = "";
    var todos = totalCon("anio");
    cont.appendChild(boton("Todos los años", nf.format(todos), 1, estado.anio === null, false, { "data-accion": "anio", "data-valor": "todos" }));
    D.anios.forEach(function (a) {
      var n = tot.get(a) || 0;
      var etiqueta = a === 2026 ? "2026 (hasta nov.)" : String(a);
      cont.appendChild(boton(etiqueta, nf.format(n), max ? n / max : 0, estado.anio === a, n === 0, { "data-accion": "anio", "data-valor": String(a) }));
    });
  }

  function renderMes() {
    var sec = $("paso-mes");
    sec.hidden = estado.anio === null;
    if (estado.anio === null) return;
    var tot = sumar("mes", function (f) { return f.mm; });
    var max = 0;
    for (var m = 1; m <= 12; m++) max = Math.max(max, tot.get(m) || 0);
    var cont = $("b-mes");
    cont.textContent = "";
    cont.appendChild(boton("Todo el año", nf.format(totalCon("mes")), 1, estado.mes === null, false, { "data-accion": "mes", "data-valor": "todos" }));
    for (m = 1; m <= 12; m++) {
      var ym = estado.anio + "-" + (m < 10 ? "0" + m : String(m));
      var existe = Boolean(D.disponible[ym]);
      var n = tot.get(m) || 0;
      cont.appendChild(boton(MESES_BOTON[m - 1], existe ? nf.format(n) : "sin datos", existe && max ? n / max : 0,
        estado.mes === m, !existe, { "data-accion": "mes", "data-valor": String(m) }));
    }
  }

  function renderTipo() {
    var tot = sumar("grupo", function (f) { return f.g; });
    var total = totalCon("grupo");
    var items = D.grupos.map(function (g, i) { return { id: i, nombre: g.nombre, n: tot.get(i) || 0 }; });
    items.sort(function (x, y) { return y.n - x.n; });
    var max = items.length ? items[0].n : 0;
    var ol = $("b-tipo");
    ol.textContent = "";
    items.forEach(function (it) {
      ol.appendChild(filaBarra(it.nombre, it.n, total, max, estado.grupo === it.id, { "data-accion": "grupo", "data-valor": String(it.id) }));
    });
  }

  function renderMarca() {
    var tot = sumar("marca", function (f) { return f.marca; });
    var total = totalCon("marca");
    var items = D.marcas.map(function (m, i) {
      return { id: i, nombre: m.nombre, n: tot.get(i) || 0, otras: m.nombre === "Otras marcas" };
    });
    items.sort(function (x, y) { return (x.otras - y.otras) || (y.n - x.n); });
    var max = 0;
    items.forEach(function (it) { if (!it.otras) max = Math.max(max, it.n); });
    var ol = $("b-marca");
    ol.textContent = "";
    items.forEach(function (it) {
      if (it.n === 0) return;
      var nombre = it.otras ? it.nombre + " (sin desglose)" : it.nombre;
      ol.appendChild(filaBarra(nombre, it.n, total, max, estado.marca === it.id, { "data-accion": "marca", "data-valor": String(it.id) }));
    });
  }

  function renderModelo() {
    var sec = $("paso-modelo");
    sec.hidden = estado.marca === null;
    if (estado.marca === null) return;
    var marca = D.marcas[estado.marca];
    var nota = $("modelo-nota");
    var ol = $("b-modelo");
    ol.textContent = "";
    if (marca.nombre === "Otras marcas") {
      nota.textContent = "Las marcas agrupadas en \"Otras marcas\" no tienen desglose por modelo en este archivo.";
      return;
    }
    nota.textContent = NOTA_MODELO;
    var tot = sumar("modelo", function (f) { return f.mo; });
    var total = totalCon("modelo");
    var items = [];
    D.modelos.forEach(function (m, i) {
      if (m.marca !== estado.marca) return;
      var n = tot.get(i) || 0;
      if (n === 0) return;
      items.push({ id: i, nombre: m.nombre, n: n, otros: m.nombre === "Otros modelos" });
    });
    items.sort(function (x, y) { return (x.otros - y.otros) || (y.n - x.n); });
    var max = 0;
    items.forEach(function (it) { if (!it.otros) max = Math.max(max, it.n); });
    items.forEach(function (it) {
      ol.appendChild(filaBarra(it.nombre, it.n, total, max, estado.modelo === it.id, { "data-accion": "modelo", "data-valor": String(it.id) }));
    });
  }

  function renderResumen() {
    var total = totalCon(null);
    var hayFiltros = estado.anio !== null || estado.mes !== null || estado.grupo !== null || estado.marca !== null || estado.modelo !== null;
    $("rv-total").textContent = nf.format(total);
    $("rv-total-texto").textContent = (total === 1 ? "denuncia registrada" : "denuncias registradas") +
      (hayFiltros ? " con estos filtros" : ", de enero de 2018 a noviembre de 2026, en todo el país");
    var cont = $("rv-filtros");
    cont.textContent = "";
    var activos = [];
    if (estado.anio !== null) activos.push({ t: String(estado.anio), q: "anio" });
    if (estado.mes !== null) activos.push({ t: MESES[estado.mes - 1], q: "mes" });
    if (estado.grupo !== null) activos.push({ t: D.grupos[estado.grupo].nombre, q: "grupo" });
    if (estado.marca !== null) activos.push({ t: D.marcas[estado.marca].nombre, q: "marca" });
    if (estado.modelo !== null) activos.push({ t: D.modelos[estado.modelo].nombre, q: "modelo" });
    activos.forEach(function (x) {
      cont.appendChild(el("button", { type: "button", "data-accion": "quitar", "data-valor": x.q, "aria-label": "Quitar el filtro " + x.t }, x.t + " ×"));
    });
    if (activos.length) cont.appendChild(el("button", { type: "button", class: "quitar-todo", "data-accion": "quitar-todo" }, "Quitar todos los filtros"));
  }

  function render() {
    renderAnio();
    renderMes();
    renderTipo();
    renderMarca();
    renderModelo();
    renderResumen();
  }

  function renderNecochea() {
    var ul = $("rv-necochea");
    ul.textContent = "";
    Object.keys(D.necochea).sort().forEach(function (a) {
      var li = el("li", {});
      li.appendChild(el("b", {}, nf.format(D.necochea[a])));
      li.appendChild(el("span", {}, a === "2026" ? "2026 (hasta noviembre)" : a));
      ul.appendChild(li);
    });
  }

  function quitar(q) {
    if (q === "anio") { estado.anio = null; estado.mes = null; }
    else if (q === "mes") estado.mes = null;
    else if (q === "grupo") estado.grupo = null;
    else if (q === "marca") { estado.marca = null; estado.modelo = null; }
    else if (q === "modelo") estado.modelo = null;
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-accion]") : null;
    if (!t || t.disabled) return;
    var accion = t.getAttribute("data-accion");
    var valor = t.getAttribute("data-valor");
    if (accion === "anio") {
      var a = valor === "todos" ? null : Number(valor);
      estado.anio = estado.anio === a ? null : a;
      if (estado.anio === null) estado.mes = null;
    } else if (accion === "mes") {
      var m = valor === "todos" ? null : Number(valor);
      estado.mes = estado.mes === m ? null : m;
    } else if (accion === "grupo") {
      var g = Number(valor);
      estado.grupo = estado.grupo === g ? null : g;
    } else if (accion === "marca") {
      var mc = Number(valor);
      estado.marca = estado.marca === mc ? null : mc;
      estado.modelo = null;
    } else if (accion === "modelo") {
      var mo = Number(valor);
      if (estado.modelo === mo) {
        estado.modelo = null;
      } else {
        estado.modelo = mo;
        estado.marca = D.modelos[mo].marca;
      }
    } else if (accion === "quitar") {
      quitar(valor);
    } else if (accion === "quitar-todo") {
      estado.anio = null; estado.mes = null; estado.grupo = null; estado.marca = null; estado.modelo = null;
    } else {
      return;
    }
    render();
  });

  NOTA_MODELO = $("modelo-nota").textContent;
  fetch("datos/robos_vehiculos.json", { cache: "no-cache" })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (datos) {
      D = preparar(datos);
      renderNecochea();
      render();
    })
    .catch(function () {
      $("rv-error").hidden = false;
    });
})();
