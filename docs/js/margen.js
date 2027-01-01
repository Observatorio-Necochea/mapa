/* Margen derecho de la computadora: frases guía y dibujos de lugares de Necochea que aparecen con cada tramo y se retiran
 * al seguir (pedido del Observatorio, 31/12/2026). En el celular queda la frase con el dibujo chico, sin movimiento.
 * En el HTML:  <aside class="margen" data-dibujo="faro"><div class="margen-fijo"><p class="margen-frase">…</p></div></aside>
 * Los trazos están en js/dibujos.js. Si el lugar tiene foto libre (FOTOS), se puede cambiar el dibujo por la foto; para
 * sumar una foto nueva: archivo en docs/fotos/, entrada en FOTOS con autor y licencia, y su registro en DATOS.md. */
(() => {
  "use strict";
  const CLAVE = "observatorio-dibujos", raiz = document.documentElement;
  const CC4 = '<a href="https://creativecommons.org/licenses/by-sa/4.0/deed.es" target="_blank" rel="noopener">CC BY-SA 4.0</a>';
  const commons = (archivo, autor) => `Foto: <a href="https://commons.wikimedia.org/wiki/File:${archivo}" target="_blank" rel="noopener">${autor}</a>, `;
  const FOTOS = {
    faro: { archivo: "fotos/faro-quequen.jpg", ancho: 450, alto: 600, texto: "El faro de Quequén, blanco con franjas negras, entre árboles",
      credito: commons("Faro-neco-quequen.JPG", "Leandro Kibisz") + '<a href="https://creativecommons.org/licenses/by-sa/2.5/deed.es" target="_blank" rel="noopener">CC BY-SA 2.5</a>, reducida' },
    puente: { archivo: "fotos/puente-colgante.jpg", ancho: 640, alto: 427, texto: "El puente colgante, pintado de rojo, visto desde la orilla",
      credito: commons("Puente_Colgante_%22Hip%C3%B3lito_Yrigoyen%22_Necochea.jpg", "Alejandro Moray, Ente Necochea de Turismo") + CC4 + ", reducida" },
    parque: { archivo: "fotos/parque-miguel-lillo.jpg", ancho: 640, alto: 480, texto: "Pinos, eucaliptos y otros árboles del Parque Miguel Lillo",
      credito: commons("Necochea_Parque_Miguel_Lillo_Buenos_Aires_Argentina.JPG", "Maria Eugenia Scarpiello") + CC4 + ", reducida" },
  };
  const margenes = [...document.querySelectorAll(".margen")];
  if (!margenes.length) return;
  try { if (localStorage.getItem(CLAVE) === "no") raiz.classList.add("sin-dibujos"); } catch (e) { /* sin almacenamiento */ }

  function figura(clave) {
    const d = (window.DIBUJOS || {})[clave];
    if (!d) return null;
    const f = document.createElement("figure");
    f.className = "margen-dibujo";
    f.innerHTML = `<div class="margen-lamina"><svg class="dibujo dibujo-${clave}" viewBox="${d.caja}" aria-hidden="true" focusable="false">${d.trazos}</svg></div><figcaption><span>${d.nombre}</span></figcaption>`;
    // Los trazos salen de a uno, en el orden en que se dibujaron.
    const trazos = f.querySelectorAll("path");
    trazos.forEach((t, i) => t.style.setProperty("--d", `${(i / trazos.length * 0.9).toFixed(2)}s`));
    const foto = FOTOS[clave];
    if (foto) {
      const lamina = f.querySelector(".margen-lamina"), dibujo = lamina.innerHTML, pie = f.querySelector("figcaption");
      const boton = document.createElement("button");
      boton.type = "button";
      boton.textContent = "Ver la foto";
      const credito = document.createElement("span");
      credito.className = "credito";
      credito.hidden = true;
      credito.innerHTML = foto.credito;
      boton.addEventListener("click", () => {
        const ver = credito.hidden;
        lamina.innerHTML = ver ? `<img src="${foto.archivo}" alt="${foto.texto}" width="${foto.ancho}" height="${foto.alto}">` : dibujo;
        credito.hidden = !ver;
        boton.textContent = ver ? "Ver el dibujo" : "Ver la foto";
      });
      pie.append(boton, credito);
    }
    return f;
  }

  margenes.forEach((m) => {
    const f = figura(m.dataset.dibujo), fijo = m.querySelector(".margen-fijo");
    if (f && fijo) fijo.append(f);
  });

  // Botón para apagar los dibujos: uno solo, en el primer margen.
  const primero = margenes[0].querySelector(".margen-fijo");
  if (primero) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "margen-ocultar";
    const rotulo = () => { b.textContent = raiz.classList.contains("sin-dibujos") ? "Mostrar los dibujos" : "Ocultar los dibujos"; };
    rotulo();
    b.addEventListener("click", () => {
      const no = raiz.classList.toggle("sin-dibujos");
      try { localStorage.setItem(CLAVE, no ? "no" : "si"); } catch (e) { /* se aplica igual */ }
      rotulo();
    });
    primero.append(b);
  }

  if (!("IntersectionObserver" in window)) return;
  raiz.classList.add("con-margen");
  const mira = new IntersectionObserver((entradas) => {
    entradas.forEach((e) => e.target.classList.toggle("a-la-vista", e.isIntersecting));
  }, { rootMargin: "-18% 0px -22% 0px" });
  margenes.forEach((m) => mira.observe(m));
})();
