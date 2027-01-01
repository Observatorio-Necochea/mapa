/* Cierra el menú del sitio al tocar afuera, con Escape o al elegir una sección. Sin este archivo el menú igual abre y cierra. */
(() => {
  "use strict";
  const menu = document.querySelector(".sitio-menu");
  if (!menu) return;
  const resumen = menu.querySelector("summary");
  const sincronizarEstado = () => resumen.setAttribute("aria-expanded", String(menu.open));
  sincronizarEstado();
  menu.addEventListener("toggle", sincronizarEstado);
  document.addEventListener("click", (e) => { if (menu.open && (!menu.contains(e.target) || e.target.closest("a"))) menu.open = false; });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !menu.open) return;
    menu.open = false;
    resumen.focus();
  });
})();
