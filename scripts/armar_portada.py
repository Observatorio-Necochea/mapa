"""Arma docs/datos/portada.json, los datos de la portada animada "Observatorio Necochea" (decisión del
Observatorio, 16/10/2026).

Uso:  python3 scripts/armar_portada.py

No descarga nada: toma capas ya verificadas del sitio y las simplifica para dibujarlas en la portada.
  - límite del partido e hidrografía (IGN), media tensión (Secretaría de Energía), gasoductos (ENARGAS);
  - focos de calor VIIRS (NASA FIRMS) y eventos del inventario local, con su año;
  - escolleras y balizas del puerto (IGN y SHN), y las nueve localidades de LOCALIDADES (DATOS.md, sección 46).
La costa se deduce del propio límite del IGN: es el tramo del borde que mira al mar, desde la esquina
sudoeste hacia el este. Como el límite está simplificado, la costa (y el mar que se dibuja debajo) es
aproximada; sirve para la portada, no para medir.
"""

import json
import math
import sys

from comun import SITIO_DATOS, aviso, escribir_json, leer_json

DECIMALES = 4

# Las nueve localidades que nombra la portada, en el orden en que aparecen (pedido del Observatorio, 01/01/2027). Coordenadas del
# nodo de cada localidad en OpenStreetMap (ODbL), leídas el 01/01/2027 a pedido suyo; antes salían de BAHRA. La comparación de
# las dos fuentes está en DATOS.md, sección 46. "j": aparecen juntas. El nombre oficial de La Dulce es Nicanor Olivera.
LOCALIDADES = [
    {"n": "Necochea", "c": [-58.7392624, -38.5545494], "j": True},
    {"n": "Quequén", "c": [-58.7162217, -38.5553375], "j": True},
    {"n": "Costa Bonita", "c": [-58.6289496, -38.5611305], "j": True},
    {"n": "Balneario Los Ángeles", "c": [-58.99671, -38.66634], "j": True},
    {"n": "Juan N. Fernández", "c": [-59.26408, -38.00527]},
    {"n": "La Dulce", "c": [-59.20334, -38.28366]},
    {"n": "Claraz", "c": [-59.28908, -37.89183]},
    {"n": "Ramón Santamarina", "c": [-59.3321102, -38.4490606]},
    {"n": "Energía", "c": [-59.3553644, -38.5587422]},
]
# Faro Quequén: nodo 5533296009 de OpenStreetMap. Coincide, a menos de 10 metros, con el punto del IGN y el SHN.
FARO = [-58.6892478, -38.5671346]


def simplificar(puntos, tolerancia):
    """Douglas-Peucker sin recursión."""
    if len(puntos) < 3:
        return puntos
    guardar = [False] * len(puntos)
    guardar[0] = guardar[-1] = True
    pila = [(0, len(puntos) - 1)]
    while pila:
        i0, i1 = pila.pop()
        (x1, y1), (x2, y2) = puntos[i0], puntos[i1]
        largo = math.dist(puntos[i0], puntos[i1])
        mejor, dmax = None, tolerancia
        for i in range(i0 + 1, i1):
            x, y = puntos[i]
            d = (abs((y2 - y1) * x - (x2 - x1) * y + x2 * y1 - y2 * x1) / largo) if largo else math.dist(puntos[i], puntos[i0])
            if d > dmax:
                mejor, dmax = i, d
        if mejor is not None:
            guardar[mejor] = True
            pila += [(i0, mejor), (mejor, i1)]
    return [p for p, g in zip(puntos, guardar) if g]


def redondear(p):
    return [round(p[0], DECIMALES), round(p[1], DECIMALES)]


def lineas(coordenadas):
    """Todas las líneas de una geometría lineal, la anide como la anide."""
    if coordenadas and isinstance(coordenadas[0][0], (int, float)):
        return [coordenadas]
    return [l for c in coordenadas for l in lineas(c)]


def largo(linea):
    return sum(math.dist(a, b) for a, b in zip(linea, linea[1:]))


def capa(nombre):
    datos = leer_json(SITIO_DATOS / nombre)
    if not datos:
        aviso(f"Falta docs/datos/{nombre}: la portada se arma sin esa capa.")
        return []
    return datos["features"]


def armar():
    """Devuelve los datos de la portada, o None si falta el límite. También la usa verificar.py, para avisar si quedó vieja."""
    limite_fc = capa("limite.geojson")
    if not limite_fc:
        aviso("Sin límite no hay portada.")
        return None
    geometria = limite_fc[0]["geometry"]
    anillos = [pol[0] for pol in (geometria["coordinates"] if geometria["type"] == "MultiPolygon" else [geometria["coordinates"]])]
    limite = [[redondear(p) for p in simplificar(a, 0.0015)] for a in anillos]

    # Costa: vértices del borde desde los que la vertical hacia el sur no vuelve a cruzar el partido.
    anillo = max(anillos, key=len)
    # Las aristas van agrupadas por franjas de longitud: cada vértice se compara solo con las de su franja, no con las 32.000.
    FRANJA = 0.001
    franjas = {}
    for a in zip(anillo, anillo[1:]):
        desde, hasta = sorted((a[0][0], a[1][0]))
        for i in range(math.floor(desde / FRANJA), math.floor(hasta / FRANJA) + 1):
            franjas.setdefault(i, []).append(a)

    def mira_al_sur(v):
        x, y = v
        for (x1, y1), (x2, y2) in franjas.get(math.floor(x / FRANJA), []):
            if (x1 <= x < x2) or (x2 <= x < x1):
                if y1 + (x - x1) * (y2 - y1) / (x2 - x1) < y - 1e-7:
                    return False
        return True

    envolvente = sorted({tuple(v) for v in anillo if mira_al_sur(v)})
    sudoeste = min(envolvente, key=lambda p: p[1])
    costa = [redondear(p) for p in simplificar([list(p) for p in envolvente if p[0] >= sudoeste[0]], 0.0008)]

    rios = []
    for f in capa("hidrografia_ign.geojson"):
        principal = (f["properties"].get("fna") or "").startswith(("Río Quequén", "Arroyo Quequén"))
        for l in lineas(f["geometry"]["coordinates"]):
            s = [redondear(p) for p in simplificar(l, 0.0015)]
            if len(s) > 1:
                rios.append({"p": principal, "c": s})

    electricidad = []
    for f in capa("media_tension.geojson"):
        for l in lineas(f["geometry"]["coordinates"]):
            if largo(l) >= 0.01:
                s = [redondear(p) for p in simplificar(l, 0.002)]
                if len(s) > 1:
                    electricidad.append(s)

    gas = []
    for f in capa("gasoductos.geojson"):
        for l in lineas(f["geometry"]["coordinates"]):
            s = [redondear(p) for p in simplificar(l, 0.0015)]
            if len(s) > 1:
                gas.append(s)

    localidades = [{**l, "c": redondear(l["c"])} for l in LOCALIDADES]

    # Puerto: la línea de cada escollera y la posición de la baliza de su punta. Con cinco decimales, porque se dibuja agrandado.
    fino = lambda p: [round(p[0], 5), round(p[1], 5)]
    puerto = capa("puerto_navegacion.geojson")
    rompeolas = [l for f in puerto if f["properties"]["tipo"] == "Rompeolas" and "String" in f["geometry"]["type"]
                 for l in lineas(f["geometry"]["coordinates"])]
    escolleras = []
    for lado in ("Norte", "Sur"):
        baliza = next(f["geometry"]["coordinates"] for f in puerto if f["properties"].get("fna") == f"Baliza Escollera {lado}")
        muro = min(rompeolas, key=lambda l: math.dist(l[-1], baliza))
        escolleras.append({"n": lado, "c": [fino(p) for p in muro[:-1]] + [fino(baliza)]})

    eventos = []
    for f in capa("inventario_local.geojson"):
        if not f["geometry"] or f["geometry"]["type"] != "Point":  # sin geometría: los registros sin ubicación
            continue
        for r in f["properties"].get("registros", []):
            if r.get("fecha"):
                eventos.append({"a": int(r["fecha"][:4]), "c": redondear(f["geometry"]["coordinates"])})
    eventos.sort(key=lambda e: e["a"])

    focos = [{"a": int(f["properties"]["acq_date"][:4]), "c": redondear(f["geometry"]["coordinates"])}
             for f in capa("incendios_viirs.geojson")]

    return {
        "nota": "Datos simplificados para la portada; las capas completas y sus fuentes están en el mapa (mapa.html).",
        "limite": limite, "costa": costa, "rios": rios, "electricidad": electricidad, "gas": gas,
        "localidades": localidades, "faro": fino(FARO), "escolleras": escolleras, "eventos": eventos, "focos": focos,
    }


def main():
    p = armar()
    if p is None:
        return 1
    escribir_json(SITIO_DATOS / "portada.json", p, compacto=True)
    print(f"Portada: límite {sum(map(len, p['limite']))} vértices, costa {len(p['costa'])}, ríos {len(p['rios'])}, "
          f"media tensión {len(p['electricidad'])}, gasoductos {len(p['gas'])}, eventos {len(p['eventos'])}, focos {len(p['focos'])}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
