"""Escribe la barra del sitio, igual en todas las páginas (pedido de Sebastián, 23/12/2026).

Uso:  python3 scripts/armar_menu.py

La barra va entre las marcas <!-- menu:inicio --> y <!-- menu:fin --> de cada página. Para sumar, sacar o
renombrar una sección se cambia SECCIONES y se vuelve a correr; el HTML entre las marcas no se toca a mano.
"""

import pathlib
import re
import sys

DOCS = pathlib.Path(__file__).resolve().parent.parent / "docs"

# (grupo, página, nombre corto para la barra, nombre completo para el menú, qué se encuentra)
SECCIONES = [
    ("Mapas", "mapa.html", "Riesgo", "Gestión del riesgo", "Inundaciones, incendios, puerto e industria"),
    ("Mapas", "playa.html", "Playa", "Servicios de playa", "Guardavidas, salud y viento"),
    ("Datos", "seguridad.html", "Seguridad", "Seguridad", "Hechos publicados y causas"),
    ("Datos", "seguridad-vial.html", "Vial", "Seguridad vial", "Siniestros en el partido"),
    ("Datos", "robos-vehiculos.html", "Robos de vehículos", "Robos de vehículos", "Denuncias en todo el país"),
    ("El Observatorio", "metodologia.html", "Metodología", "Metodología y fuentes", "Cómo se arma y de dónde sale cada dato"),
    ("El Observatorio", "metodologia.html#contacto", None, "Contacto y correcciones", None),
    ("El Observatorio", "metodologia.html#aviso-legal", None, "Aviso legal y responsabilidad", None),
]

CAPAS = '<button id="boton-capas" type="button" aria-controls="panel" aria-expanded="false">Capas</button>'
# Formulario del inventario local (KoboToolbox); el mismo enlace está en datos/fuentes.json (url_formulario).
SUMAR = ('<a class="boton-colaborar" href="https://ee.kobotoolbox.org/x/JsHKYrg5" target="_blank" rel="noopener" '
         'title="Formulario para sumar un evento adverso o una vulnerabilidad que ya publicó un medio, un organismo oficial '
         'o un fallo judicial. No es un canal de denuncias ni de reclamos. Se publica después de revisarlo.">'
         '<span class="largo">Sumar una noticia</span><span class="corto">Sumar</span></a>')
BOTONES = {"mapa.html": [CAPAS, SUMAR], "playa.html": [CAPAS], "metodologia.html": [SUMAR]}
PAGINAS = ["index.html"] + [s[1] for s in SECCIONES if "#" not in s[1]]


def barra(pagina):
    actual = lambda p: ' aria-current="page"' if p == pagina else ""
    lista = "".join(f'<a href="{p}"{actual(p)}>{corto}</a>' for _, p, corto, _, _ in SECCIONES if corto)
    hoja, grupo = [], None
    for g, p, _, largo, que in SECCIONES:
        if g != grupo:
            hoja.append(f"      <p>{g}</p>")
            grupo = g
        hoja.append(f'      <a href="{p}"{actual(p)}>{largo}{f"<small>{que}</small>" if que else ""}</a>')
    botones = BOTONES.get(pagina, [])
    clase = "sitio con-botones" if botones else "sitio"
    return "\n".join([
        f'<nav class="{clase}" aria-label="Secciones del sitio">',
        '  <a class="sitio-marca" href="./">Observatorio <span>Necochea</span></a>',
        f'  <div class="sitio-lista">{lista}</div>',
        *[f"  {b}" for b in botones],
        '  <details class="sitio-menu"><summary><span class="rayas" aria-hidden="true"></span>Menú</summary>',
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
        ruta.write_text(nuevo, encoding="utf-8")
    print(f"Barra escrita en {len(PAGINAS)} páginas")


if __name__ == "__main__":
    main()
