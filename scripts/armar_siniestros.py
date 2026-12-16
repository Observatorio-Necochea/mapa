"""Arma docs/datos/siniestros.json, los datos de la página "Datos sobre seguridad vial" (seguridad-vial.html)
(pedido de Sebastián, 15/12/2026: relevar los accidentes de tránsito de julio a hoy, "Capa aparte").

Uso:  python3 scripts/armar_siniestros.py RUTA_DE_LA_PLANILLA.xlsx

La planilla es siniestros_viales_jul_dic_2026.xlsx (hojas Siniestros y Notas), del relevamiento de
prensa del departamento judicial Necochea (partidos de Necochea, Lobería y San Cayetano). No va al
repositorio: tiene la esquina o el kilómetro de cada siniestro, que el sitio no publica.

Es una capa aparte de la base de delitos: no se suma a sus totales. Allí los siniestros viales entran
solo si hubo fiscalía o denuncia (regla v3, 12/12/2026); acá entran todos los publicados. Cuando un
siniestro también está en la base de delitos, se anota su código y no se cuenta dos veces.

Mismas reglas que scripts/armar_seguridad.py, del que se toman la limpieza de calles y nombres y la
codificación de los links: sin nombres de personas, sin domicilios ni esquinas, sin la dirección de la
nota escrita en texto plano.
"""

import collections
import datetime
import json
import re
import sys

from armar_seguridad import NOMBRES, link, texto
from comun import SITIO_DATOS, aviso, escribir_json
from leer_xlsx import fecha_excel, leer_xlsx

DESDE = datetime.date(2026, 7, 1)
# Localidades que la planilla escribe de varias formas.
LOCALIDADES = {
    "Necochea; Quequén": "Necochea y Quequén", "Quequén y Necochea": "Necochea y Quequén",
    "Necochea / Quequén": "Necochea y Quequén",
}


# Además de las esquinas numeradas que limpia armar_seguridad, en los siniestros aparecen calles con
# nombre y kilómetros de ruta: la capa muestra la ruta o la zona, no el punto.
CALLES_NOMBRE = [
    (r"\s+(?:en|sobre|por|de)\s+(?:la\s+)?(?:avenida|av\.|calle)\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)?(?:\s+y\s+\d{1,4})?", ""),
    (r"\s+(?:en el|a la altura del)\s+(?:kil[oó]metro|km\.?)\s*\d+(?:[.,]\d+)?(?:\s*(?:y|al|-)\s*\d+(?:[.,]\d+)?)?\s+de\s+la\s+", " en la "),
    (r",?\s+(?:cerca del|a la altura del|en el)\s+(?:kil[oó]metro|km\.?)\s*\d+(?:[.,]\d+)?(?:\s*(?:y|al|-)\s*\d+(?:[.,]\d+)?)?", ""),
    (r",?\s+(?:kil[oó]metro|km\.?)\s*\d+(?:[.,]\d+)?(?:\s*(?:y|al|-)\s*\d+(?:[.,]\d+)?)?", ""),
]


def limpio(v, quien, cambios):
    if v not in (None, ""):
        # "en avenida 58 y calle 65": la limpieza general dejaría "y calle 65" suelto.
        v = re.sub(r"\s+(?:en|sobre)\s+(?:la\s+)?(?:avenida|av\.)\s*\d{1,4}\s+y\s+(?:calle\s+)?\d{1,4}", "", str(v), flags=re.I)
    t = texto(v, quien, cambios)
    if t is None:
        return None
    orig = t
    for p, r in CALLES_NOMBRE:
        t = re.sub(p, r, t, flags=re.I)
    t = re.sub(r"\s*\(\s*\)", "", t)
    t = re.sub(r"\s+([,;.:])", r"\1", re.sub(r"\s{2,}", " ", t)).strip()
    if t != orig:
        cambios.append((quien, orig, t))
    return t


# Descripciones que la limpieza automática deja rotas porque eran casi solo esquinas: texto para la web,
# escrito a mano con lo mismo que dice la planilla, sin la ubicación.
DESCRIPCION_WEB = {
    "SV-2026-0078": "Una camioneta y una moto enduro chocaron en el centro; el tránsito se interrumpió parcialmente.",
    "SV-2026-0121": "Dos autos chocaron en Quequén; una mujer con contusiones fue trasladada por el SAME al Hospital Municipal.",
    "SV-2026-0139": "Uno de tres siniestros viales que una misma nota informó en Necochea el fin de semana; entre los tres hubo dos heridos. Sin intervención penal informada.",
    "SV-2026-0140": "Uno de tres siniestros viales que una misma nota informó en Necochea el fin de semana; entre los tres hubo dos heridos. Sin intervención penal informada.",
}


def fecha(v):
    v = fecha_excel(v)
    return v.strftime("%d-%m-%Y") if isinstance(v, datetime.date) else None


def numero(v):
    if v in (None, ""):
        return None
    try:
        return int(float(v))
    except ValueError:
        return None


def tabla(hojas, nombre):
    filas = hojas[nombre]
    cab = filas[0]
    return [dict(zip(cab, f + [None] * (len(cab) - len(f)))) for f in filas[1:] if f and f[0]]


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    hojas = leer_xlsx(sys.argv[1])
    cambios = []

    notas = collections.defaultdict(list)
    for x in tabla(hojas, "Notas"):
        c = x["codigo"]
        notas[c].append({
            "medio": x["medio"], "fecha": fecha(x["fecha_publicacion"]),
            "titulo": limpio(x["titulo"], c + " título", cambios),
            "enlace": link({"fuente_url": x["link_completo"]}),
            "seguimiento": x["tipo_nota"] != "nota",
        })

    siniestros, meses = [], set()
    for x in tabla(hojas, "Siniestros"):
        c = x["codigo"]
        mes = x["mes_computo"]
        meses.add(mes)
        hecho, desde, hasta = fecha(x["fecha_hecho"]), fecha(x["fecha_desde"]), fecha(x["fecha_hasta"])
        delitos = [d.strip() for d in str(x["en_base_delitos"] or "").split(",") if d.strip().startswith("NEC-")]
        loc = LOCALIDADES.get(x["localidad"], x["localidad"])
        ns = sorted(notas.get(c, []), key=lambda n: (n["seguimiento"], (n["fecha"] or "")[6:] + (n["fecha"] or "")[3:5] + (n["fecha"] or "")[:2]))
        if not ns:
            sys.exit(f"{c} no tiene notas en la hoja Notas")
        siniestros.append({
            "id": c, "verificado": x["verificado"] == "Sí",
            "fecha": hecho or hasta, "exacta": bool(hecho), "desde": desde, "hasta": hasta,
            "criterio": x["fecha_criterio"], "conocimiento": fecha(x["fecha_conocimiento"]), "mes": mes,
            "partido": x["partido"], "localidad": None if loc in (None, "Sin dato") else loc,
            "zona": x["zona_general"], "tipo": x["tipo_siniestro"],
            "vehiculos": [v.strip() for v in str(x["vehiculos"] or "").split(",") if v.strip() and v.strip() != "Sin dato"],
            "heridos": numero(x["heridos"]), "graves": numero(x["heridos_graves"]), "fallecidos": numero(x["fallecidos"]),
            "fuga": x["fuga"] == "Sí", "alcohol": x["alcohol_informado"] == "Sí",
            "intervencion": x["intervencion_judicial"], "delitos": delitos,
            "descripcion": DESCRIPCION_WEB.get(c) or limpio(x["descripcion_breve"], c + " descripción", cambios),
            "notas": ns,
        })

    # Mismos controles finales que la base de delitos: ni nombres de la lista ni direcciones en texto plano.
    publicado = json.dumps(siniestros, ensure_ascii=False)
    for p, _ in NOMBRES:
        m = re.search(p, publicado)
        if m:
            sys.exit(f"Quedó un nombre en el texto publicado: {m.group(0)}")
    if re.search(r"https?://", publicado):
        sys.exit("Quedó una dirección en texto plano en lo publicado")
    sin = sum(1 for s in siniestros for n in s["notas"] if not n["enlace"])
    aviso(f"Notas sin link en la planilla: {sin}")

    orden = sorted(meses, key=lambda m: m[3:] + m[:2])
    hasta = max(datetime.datetime.strptime(s["conocimiento"], "%d-%m-%Y").date() for s in siniestros)
    datos = {
        "generado": datetime.date.today().strftime("%d-%m-%Y"),
        "periodo": {"desde": DESDE.strftime("%d-%m-%Y"), "hasta": hasta.strftime("%d-%m-%Y"), "meses": orden},
        "siniestros": siniestros,
    }
    escribir_json(SITIO_DATOS / "siniestros.json", datos, compacto=True)
    v = sum(s["verificado"] for s in siniestros)
    aviso(f"{len(siniestros)} siniestros ({v} verificados) y {sum(len(s['notas']) for s in siniestros)} notas -> docs/datos/siniestros.json")
    for q, a, b in cambios:
        print("---", q, "\n  antes:", a, "\n  ahora:", b)


if __name__ == "__main__":
    main()
