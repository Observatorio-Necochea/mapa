"""Mide el ancho de la playa a lo largo de la costa del partido, para la franja de arena de la portada
(pedido del Observatorio, 31/12/2026: "la arena debe respetar la arena de costa. Una franja con distintos anchos").

Uso:  python3 -m pip install numpy scipy rasterio
      python3 scripts/medir_playa.py

Fuentes abiertas (DATOS.md, sección 45): imágenes Sentinel-2 (Copernicus), 10 m por píxel, y modelo de alturas
Copernicus GLO-30. Se leen solo los recortes necesarios, sin guardar las imágenes. Escribe docs/datos/playa_ancho.json.

Cada 100 m de costa se traza una línea perpendicular, del mar hacia tierra:
  - empieza en el último punto con agua (banda infrarroja B11 baja; la espuma cuenta como agua);
  - frente al Parque Miguel Lillo y a la ciudad, hasta la escollera sur, termina en la primera calle o vegetación;
  - en el resto termina en la primera vegetación o construcción, o al pie del médano: donde el terreno pasa los
    5 m de altura. Sin ese límite, en los campos de médanos la arena sigue uno o dos kilómetros tierra adentro.
Se promedian las dos fechas, se descartan las líneas sueltas que se escapan (mediana de cinco) y se publica un valor
cada 500 m. El canal del puerto queda como corte, sin ancho.
"""

import os
import sys

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.warp import reproject, transform
from rasterio.windows import from_bounds
from scipy import ndimage as nd

from comun import SITIO_DATOS, aviso, escribir_json

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
IMAGENES = [("2026-12-23", "S2C"), ("2026-12-28", "S2B")]        # sin nubes sobre la costa
S2 = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/21/H/{c}/{a}/{m}/{s}_21H{c}_{f}_0_L2A/{b}.tif"
ALTURAS = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S39_00_{o}_00_DEM/Copernicus_DSM_COG_10_S39_00_{o}_00_DEM.tif"
X0, X1, Y0, Y1 = 294000, 364000, 5706000, 5735000               # recorte, UTM 21 sur (EPSG:32721)
CIUDAD, CANAL = (346000, 351500), (351500, 352450)               # tramos en x UTM, leídos en la imagen
PIE_MEDANO = 5                                                   # metros
FORMA = ((Y1 - Y0) // 10, (X1 - X0) // 10)


def banda(fecha, satelite, b):
    a, m, _ = fecha.split("-")
    salida = np.zeros(FORMA, "float32")
    for cuadro, x0, x1 in (("TT", X0, 304000), ("UT", 304000, X1)):
        url = S2.format(c=cuadro, a=a, m=int(m), s=satelite, f=fecha.replace("-", ""), b=b)
        with rasterio.open(url) as d:
            v = from_bounds(x0, Y0, x1, Y1, d.transform)
            salida[:, (x0 - X0) // 10:(x1 - X0) // 10] = d.read(
                1, window=v, out_shape=(FORMA[0], (x1 - x0) // 10), resampling=Resampling.bilinear)
    return salida + 1


def alturas():
    salida = np.zeros(FORMA, "float32")
    for oeste in ("W060", "W059"):
        parte = np.full(FORMA, np.nan, "float32")
        with rasterio.open(ALTURAS.format(o=oeste)) as d:
            reproject(rasterio.band(d, 1), parte, dst_transform=from_origin(X0, Y1, 10, 10), dst_crs="EPSG:32721",
                      dst_nodata=np.nan, resampling=Resampling.bilinear)
        salida = np.where(np.isnan(parte), salida, parte)
    return salida


def leer(capa, x, y):
    """Valor de la capa en coordenadas UTM, interpolado."""
    i = np.clip((Y1 - y) / 10 - .5, 0, FORMA[0] - 1.01)
    j = np.clip((x - X0) / 10 - .5, 0, FORMA[1] - 1.01)
    a, b = i.astype(int), j.astype(int)
    u, v = i - a, j - b
    return ((1 - u) * ((1 - v) * capa[a, b] + v * capa[a, b + 1]) + u * ((1 - v) * capa[a + 1, b] + v * capa[a + 1, b + 1])).astype("float32")


def mar_abierto(agua):
    """Solo el mar: sin el río, el canal del puerto ni las lagunas."""
    ancho = nd.maximum_filter(nd.minimum_filter(agua.astype("uint8"), 33), 33)
    etiquetas, _ = nd.label(ancho)
    return etiquetas == etiquetas[2700, 6000]


def medir(fecha, satelite, xs, costa, pendiente, alto):
    azul, rojo, infra, swir = (banda(fecha, satelite, b) for b in ("B02", "B04", "B08", "B11"))
    ndvi, calido = (infra - rojo) / (infra + rojo), (rojo - azul) / (rojo + azul)
    d = np.arange(-400, 900, 5.)
    anchos = []
    for x, y, p in zip(xs, costa, pendiente):
        largo = np.hypot(1, p)
        px, py = x - p / largo * d, y + d / largo
        s = leer(swir, px, py)
        agua, orilla, seco = s < 850, 0, 0
        for j in range(len(d)):                                  # último punto con agua, sin saltar más de 40 m secos
            if agua[j]:
                orilla, seco = j, 0
            else:
                seco += 5
            if seco > 40 and orilla:
                break
        verde = (leer(ndvi, px, py) > .25) & (leer(infra, px, py) > 1800)
        gris = (leer(calido, px, py) < .15) & (s > 1500)         # techos y pavimento; la arena es más cálida
        medano = leer(alto, px, py) > PIE_MEDANO
        fin = None
        for m in range(orilla + 1, len(d) - 22):
            if CIUDAD[0] <= x < CIUDAD[1]:                       # las carpas y los balnearios no cortan la playa
                fuera = (verde | gris)[m:m + 20]
                if fuera[0] and fuera.mean() >= .85:
                    fin = m
            elif verde[m:m + 3].all() or medano[m:m + 3].all() or (gris[m:m + 4].all() and d[m] - d[orilla] > 30):
                fin = m
            if fin:
                break
        anchos.append(d[fin] - d[orilla] if fin else np.nan)
    return np.array(anchos)


def main():
    xs = np.arange(294500, 363800, 20)
    mar = mar_abierto(banda(*IMAGENES[1], "B11") - 1 < 850)
    ys = np.array([Y1 - 10 * np.argmax(mar[:, (x - X0) // 10]) for x in xs], float)
    suave = nd.gaussian_filter1d(nd.median_filter(ys, 15), 20)
    pendiente = np.gradient(suave, 20.)
    alto = alturas()
    x, y = xs[::5], suave[::5]
    fechas = [medir(f, s, x, y, pendiente[::5], alto) for f, s in IMAGENES]
    canal = (x >= CANAL[0]) & (x < CANAL[1])
    media = np.nanmean(fechas, axis=0)
    tramos = [x < CANAL[0], x >= CANAL[1]]
    lon, lat = (np.array(v) for v in transform("EPSG:32721", "EPSG:4326", x, y))
    filas = []
    for t in tramos:
        limpio = np.array([np.nanmedian(media[t][max(0, i - 2):i + 3]) for i in range(t.sum())])
        for i in range(0, len(limpio), 5):
            filas.append([round(float(lon[t][i:i + 5].mean()), 4), int(round(float(limpio[i:i + 5].mean())))])
    dif = np.abs(fechas[0] - fechas[1])[~canal]
    aviso(f"{len(filas)} valores; mínimo {min(f[1] for f in filas)} m, mediana {np.median([f[1] for f in filas]):.0f} m, "
          f"máximo {max(f[1] for f in filas)} m; diferencia mediana entre fechas {np.nanmedian(dif):.0f} m")
    escribir_json(SITIO_DATOS / "playa_ancho.json", {
        "nota": "Ancho de la playa cada 500 m de costa, en metros: del agua a la primera calle, vegetación o pie de médano. Medido en "
                "imágenes Sentinel-2 del 23/12/2026 y del 28/12/2026 (datos Copernicus Sentinel 2026 modificados) y alturas Copernicus "
                "GLO-30. Lo arma scripts/medir_playa.py; el detalle está en DATOS.md, sección 45.",
        "canal": [round(float(lon[canal][0]), 4), round(float(lon[canal][-1]), 4)],
        "ancho": filas,
    })
    return 0


if __name__ == "__main__":
    sys.exit(main())
