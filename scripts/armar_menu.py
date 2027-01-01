"""Escribe la barra y el pie del sitio, iguales en todas las páginas (pedidos del Observatorio, 23 y 31/12/2026).

Uso:  python3 scripts/armar_menu.py

La barra va entre las marcas <!-- menu:inicio --> y <!-- menu:fin --> de cada página, y el pie entre <!-- pie:inicio -->
y <!-- pie:fin --> (los dos mapas no llevan pie). Para sumar, sacar o renombrar una sección se cambia SECCIONES y se
vuelve a correr; el HTML entre las marcas no se toca a mano.
"""

import pathlib
import re
import sys

DOCS = pathlib.Path(__file__).resolve().parent.parent / "docs"

# (grupo, página, nombre corto para la barra, nombre completo para el menú, qué se encuentra, principal)
SECCIONES = [
    ("Mapas", "mapa.html", "Riesgo", "Gestión del riesgo", "Inundaciones, incendios, puerto e industria", True),
    ("Mapas", "playa.html", "Playa", "Servicios de playa", "Guardavidas, salud y viento", True),
    ("Datos", "seguridad.html", "Seguridad", "Seguridad", "Hechos publicados y causas", True),
    ("Datos", "seguridad-vial.html", "Accidentes de tránsito", "Accidentes de tránsito", "Siniestros en el partido", True),
    ("El Observatorio", "observatorio.html", None, "¿Qué es el Observatorio Necochea?", None, False),
    ("El Observatorio", "metodologia.html", "Metodología", "Metodología y fuentes", "Cómo se arma y de dónde sale cada dato", True),
    ("El Observatorio", "metodologia.html#contacto", None, "Contacto y correcciones", None, False),
    ("El Observatorio", "metodologia.html#aviso-legal", None, "Aviso legal y responsabilidad", None, False),
]

CAPAS = '<button id="boton-capas" type="button" aria-controls="panel" aria-expanded="false">Capas</button>'
# Formulario del inventario local (KoboToolbox); el mismo enlace está en datos/fuentes.json (url_formulario).
SUMAR = ('<a class="boton-colaborar" href="https://ee.kobotoolbox.org/x/JsHKYrg5" target="_blank" rel="noopener" '
         'title="Formulario para sumar un evento adverso o una vulnerabilidad que ya publicó un medio, un organismo oficial '
         'o un fallo judicial. No es un canal de denuncias ni de reclamos. Se publica después de revisarlo.">'
         '<span class="largo">Sumar una noticia</span><span class="corto">Sumar</span></a>')
BOTONES = {"mapa.html": [CAPAS, SUMAR], "playa.html": [CAPAS]}
# Botón del modo claro u oscuro (js/tema.js). Dibujos de Lucide (ISC): moon y sun.
TEMA = ('<button class="sitio-tema" type="button" aria-label="Pasar a modo claro"><svg viewBox="0 0 24 24" aria-hidden="true">'
        '<path class="luna" d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>'
        '<g class="sol"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2'
        'M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></g></svg></button>')
SIN_PIE = {"mapa.html", "playa.html"}
PIE = """<footer class="pie">
  <div class="pie-grilla">
    <section>
      <h2>Documentación</h2>
      <ul>
        <li><a href="metodologia.html">Metodología y fuentes</a></li>
        <li><a href="observatorio.html">¿Qué es el Observatorio?</a></li>
        <li><a href="https://github.com/Observatorio-Necochea/mapa/blob/main/BIBLIOGRAFIA.md" target="_blank" rel="noopener">Bibliografía</a></li>
        <li><a href="metodologia.html#aviso-legal">Aviso legal y responsabilidad</a></li>
      </ul>
    </section>
    <section>
      <h2>Transparencia y código abierto</h2>
      <ul>
        <li><a href="https://github.com/Observatorio-Necochea/mapa" target="_blank" rel="noopener">Repositorio del proyecto</a></li>
        <li><a href="https://github.com/Observatorio-Necochea/mapa/tree/main/rendicion-de-cuentas" target="_blank" rel="noopener">Rendición de cuentas</a></li>
      </ul>
      <p>Sin pauta publicitaria. Sostenido con donaciones voluntarias.</p>
      <p>Código bajo licencia MIT.</p>
    </section>
    <section>
      <h2>Contacto y emergencias</h2>
      <p><a href="mailto:observatorionecochea@proton.me">observatorionecochea@proton.me</a></p>
      <p>No recibe denuncias. Para emergencias:</p>
      <p class="telefonos">911 Policía / Emergencias · 100 Bomberos · 103 Defensa Civil · 107 Salud</p>
    </section>
  </div>
</footer>"""
PAGINAS = ["index.html"] + [s[1] for s in SECCIONES if "#" not in s[1]]


def barra(pagina):
    actual = lambda p: ' aria-current="page"' if p == pagina else ""
    lista = "".join(f'<a href="{p}"{actual(p)}>{corto}</a>'
                    for _, p, corto, _, _, principal in SECCIONES if corto and principal)
    hoja, grupo = [], None
    grupos_principales = {
        nombre: all(principal for g, _, _, _, _, principal in SECCIONES if g == nombre)
        for nombre, *_ in SECCIONES
    }
    for g, p, _, largo, que, principal in SECCIONES:
        if g != grupo:
            attr = ' data-principal="true"' if grupos_principales[g] else ""
            hoja.append(f"      <p{attr}>{g}</p>")
            grupo = g
        clase = ' class="sitio-acerca"' if p == "observatorio.html" else ""
        principal_attr = ' data-principal="true"' if principal else ""
        hoja.append(f'      <a href="{p}"{clase}{principal_attr}{actual(p)}>{largo}{f"<small>{que}</small>" if que else ""}</a>')
    botones = BOTONES.get(pagina, [])
    clase = " ".join(["sitio"] + ["con-botones"] * bool(botones) + ["con-sumar"] * (SUMAR in botones))
    return "\n".join([
        f'<nav class="{clase}" aria-label="Secciones del sitio">',
        # El logo lo dibuja scripts/armar_logo.py. El nombre va siempre, aunque en pantallas chicas no se vea.
        '  <a class="sitio-marca" href="./"><img src="iconos/marca-barra.svg" width="32" height="32" alt="">'
        '<b>Observatorio <span>Necochea</span></b></a>',
        f'  <div class="sitio-lista">{lista}</div>',
        *[f"  {b}" for b in botones],
        f"  {TEMA}",
        '  <details class="sitio-menu"><summary aria-expanded="false"><span class="rayas" aria-hidden="true"></span><span class="rotulo-mas">Más</span></summary>',
        '    <div class="sitio-hoja">', *hoja, "    </div>", "  </details>", "</nav>",
    ])


def main():
    for pagina in PAGINAS:
        ruta = DOCS / pagina
        t = ruta.read_text(encoding="utf-8")
        nuevo, n = re.subn(r"<!-- menu:inicio.*?-->.*?<!-- menu:fin -->",
                           lambda _: f"<!-- menu:inicio (lo escribe scripts/armar_menu.py) -->\n{barra(pagina)}\n<!-- menu:fin -->", t, flags=re.S)
        if n != 1:
            sys.exit(f"{pagina}: se espera una sola marca de menú y hay {n}")
        if pagina not in SIN_PIE:
            nuevo, n = re.subn(r"<!-- pie:inicio.*?-->.*?<!-- pie:fin -->",
                               lambda _: f"<!-- pie:inicio (lo escribe scripts/armar_menu.py) -->\n{PIE}\n<!-- pie:fin -->", nuevo, flags=re.S)
            if n != 1:
                sys.exit(f"{pagina}: se espera una sola marca de pie y hay {n}")
        ruta.write_text(nuevo, encoding="utf-8")
    print(f"Barra y pie escritos en {len(PAGINAS)} páginas")


if __name__ == "__main__":
    main()
