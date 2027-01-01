"""Dibuja el logo del Observatorio y los íconos del sitio (versión elegida el 01/01/2027: "el río celeste").

Uso:  python3 scripts/armar_logo.py      (los PNG necesitan: pip install cairosvg)

Es un monograma: el círculo es la O y el río que lo cruza es la diagonal de la N. Abajo a la izquierda, la arena;
arriba a la derecha, el mar. El río es una estilización del Quequén, no el trazado real. Las dos astas de la N son huecos:
toman el color del fondo. Un plano es el otro girado 180 grados. Todo sale de las medidas de abajo; los archivos de
docs/iconos no se tocan a mano.
"""

from pathlib import Path

DESTINO = Path(__file__).resolve().parent.parent / "docs" / "iconos"
R = 50.0                                   # radio del círculo, centrado en (0, 0)
# Eje del río: tres tramos (Bézier cúbicas); la otra mitad es la misma, girada.
EJE = [[(-70, -33.2), (-60.3, -32.8), (-50.7, -32.4), (-41, -32)], [(-41, -32), (-17, -31), (-9, -17), (0, 0)]]
EJE += [[(-x, -y) for x, y in reversed(tramo)] for tramo in reversed(EJE)]
# Medidas: ancho del río, ancho del asta, distancia del asta al centro. "Chica" engorda los trazos para 16 a 48 píxeles.
GRANDE, CHICA = (11.6, 11.6, 16.4), (12.5, 12.5, 15.5)
BASE_ASTA = 29.0
# Colores (arena, mar, río). Sobre fondo oscuro el petróleo pasa a casi blanco y el celeste baja un punto para no perderse.
CLARO = ("#d9bf8c", "#0a3445", "#7fd0e6")
OSCURO = ("#dcc598", "#e8f1f3", "#4fb0cc")
PETROLEO = "#0a3445"


def n(v):
    """Número corto, sin ceros de más ni "-0"."""
    return f"{round(v, 2) + 0:g}"


def partir(b, t):
    """Parte una Bézier cúbica en t (De Casteljau)."""
    m = lambda p, q: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
    a, c, d = m(b[0], b[1]), m(b[1], b[2]), m(b[2], b[3])
    e, f = m(a, c), m(c, d)
    g = m(e, f)
    return [b[0], a, e, g], [g, f, d, b[3]]


def buscar(b, f):
    """t donde f(punto) cambia de signo."""
    bajo, alto = 0.0, 1.0
    signo = f(b[0]) > 0
    for _ in range(50):
        t = (bajo + alto) / 2
        if (f(partir(b, t)[0][3]) > 0) == signo:
            bajo = t
        else:
            alto = t
    return (bajo + alto) / 2


def plano(asta, x0):
    """La mitad de arena: el eje del río, con el hueco del asta izquierda, cerrada por el borde del círculo."""
    _, izquierdo, derecho, _ = EJE             # los tramos de las puntas quedan fuera del círculo
    borde = lambda p: p[0] ** 2 + p[1] ** 2 - R * R
    _, resto = partir(izquierdo, buscar(izquierdo, borde))
    a, resto = partir(resto, buscar(resto, lambda p: p[0] + x0 + asta))
    _, c = partir(resto, buscar(resto, lambda p: p[0] + x0))
    d, _ = partir(derecho, buscar(derecho, borde))
    punto = lambda p: f"{n(p[0])} {n(p[1])}"
    curva = lambda b: "C" + " ".join(map(punto, b[1:]))
    return (f"M{punto(a[0])}{curva(a)}V{n(BASE_ASTA)}H{n(-x0)}V{n(c[0][1])}{curva(c)}{curva(d)}"
            f"A{n(R)} {n(R)} 0 0 1 {punto(a[0])}Z")


def marca(medidas, colores=None):
    """El dibujo en coordenadas propias. Sin colores, usa las clases a, m y r (para el ícono que cambia con el modo)."""
    rio, asta, x0 = medidas
    d = plano(asta, x0)
    pinta = (lambda i, attr: f'{attr}="{colores[i]}"') if colores else (lambda i, attr: f'class="{"amr"[i]}"')
    eje = f"M{n(EJE[0][0][0])} {n(EJE[0][0][1])}" + "".join("C" + " ".join(f"{n(x)} {n(y)}" for x, y in b[1:]) for b in EJE)
    return (f'<path {pinta(0, "fill")} d="{d}"/><path {pinta(1, "fill")} transform="rotate(180)" d="{d}"/>'
            f'<clipPath id="o"><circle r="{n(R)}"/></clipPath>'
            f'<path clip-path="url(#o)" fill="none" {pinta(2, "stroke")} stroke-width="{n(rio)}" d="{eje}"/>')


def suelto(dibujo, estilo=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-52 -52 104 104">{estilo}{dibujo}</svg>\n'


def cuadrado(ocupa, esquina):
    """Ícono con fondo: "ocupa" es la parte del lado que llena el círculo."""
    e = 512 * ocupa / (2 * R)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="{esquina}" '
            f'fill="{PETROLEO}"/><g transform="translate(256 256) scale({n(e)})">{marca(GRANDE, OSCURO)}</g></svg>\n')


def main():
    a, m, r = CLARO
    a2, m2, r2 = OSCURO
    estilo = (f"<style>.a{{fill:{a}}}.m{{fill:{m}}}.r{{stroke:{r}}}@media (prefers-color-scheme:dark)"
              f"{{.a{{fill:{a2}}}.m{{fill:{m2}}}.r{{stroke:{r2}}}}}</style>")
    archivos = {
        "icono.svg": suelto(marca(CHICA), estilo),             # pestaña del navegador
        "marca-barra.svg": suelto(marca(CHICA, OSCURO)),       # barra del sitio, oscura en los dos modos
        "logo.svg": suelto(marca(GRANDE, CLARO)),              # fondo claro: informes y papel
        "logo-oscuro.svg": suelto(marca(GRANDE, OSCURO)),      # fondo oscuro
        "icono-maskable.svg": cuadrado(0.66, 0),               # Android lo recorta: todo entra en la zona segura
    }
    for nombre, texto in archivos.items():
        (DESTINO / nombre).write_text(texto, encoding="utf-8")
    try:
        import cairosvg
    except ImportError:
        print("SVG escritos. Para los PNG: pip install cairosvg")
        return
    # iPhone redondea las esquinas por su cuenta y no admite transparencia: va cuadrado entero.
    for nombre, svg, lado in [("icono-180.png", cuadrado(0.76, 0), 180), ("icono-192.png", cuadrado(0.78, 96), 192),
                              ("icono-512.png", cuadrado(0.78, 96), 512), ("icono-maskable-512.png", archivos["icono-maskable.svg"], 512)]:
        cairosvg.svg2png(bytestring=svg.encode(), write_to=str(DESTINO / nombre), output_width=lado, output_height=lado)
    print(f"{len(archivos)} SVG y 4 PNG en docs/iconos")


if __name__ == "__main__":
    main()
