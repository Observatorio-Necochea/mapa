"""Arma docs/datos/seguridad.json, los datos de la sección "Datos públicos sobre la seguridad"
(pedido de Sebastián, 15/12/2026).

Uso:  python3 scripts/armar_seguridad.py RUTA_DE_LA_CARGA.xlsx

La carga es la planilla del relevamiento de hechos delictivos publicados en la prensa del
departamento judicial Necochea (partidos de Necochea, Lobería y San Cayetano), con el esquema v4.
La planilla NO va al repositorio: tiene domicilios y notas internas que el sitio no publica.
Este script saca solo lo que la sección muestra y deja afuera, por regla del proyecto:
  - domicilios, barrios, calles, coordenadas, observaciones internas;
  - nombres de personas (decisión de Sebastián, 15/12/2026: "no publicamos nombres porque esta no
    es una página para andar juzgando personas"). Los títulos de las notas son de los medios y a
    veces nombran a alguien: el nombre se reemplaza por "[nombre omitido]" (lista NOMBRES, abajo).
Al sumar un mes, revisar los títulos nuevos y completar NOMBRES antes de publicar: el script frena
si encuentra en el texto publicado un nombre de la lista.

Fuera de la planilla, el script solo calcula la marca "mayor pena" (ver MAYOR_PENA).
"""

import collections
import datetime
import json
import re
import sys

from comun import SITIO_DATOS, aviso, escribir_json
from leer_xlsx import fecha_excel, leer_xlsx

# Período publicado: los meses ya cerrados y revisados del relevamiento.
MESES = ["07-2026", "08-2026", "09-2026", "10-2026", "11-2026"]
DESDE, HASTA = datetime.date(2026, 7, 1), datetime.date(2026, 11, 30)

# Nombres de personas que aparecen en títulos o textos copiados de los medios.
NOMBRES = [
    (r"\bfamilia Appella\b", "familia de la víctima"),
    (r"\bCaso Fontela\b", "Caso [nombre omitido]"),
    (r"\b(?:Marcos Aprea|Germán Appella|Antonella Álvarez|Jorge Dufau)\b", "[nombre omitido]"),
    (r"\b(?:Aprea|Appella|Dufau|Fontela|Magalí)\b", "[nombre omitido]"),
]

# Las direcciones (URL) de las notas también pueden llevar el nombre de una persona aunque el título ya
# no lo muestre. Mientras Sebastián no diga otra cosa, esos links no se publican: se ven el medio, la
# fecha y el título. Se ocultan si la planilla lo marca, si el título tenía un nombre omitido o si la
# dirección trae uno de estos nombres (víctimas, acusados y funcionarios citados en las notas).
NOMBRES_EN_LINKS = re.compile(
    r"apella|appella|aprea|brandi|coqueti|maldonado|dufau|duffau|ermiaga|garda-sanchez|frascuelli|ferloni|"
    r"cipolletti|sabatini|larrarte|pierrestegui|lhez|soplan|ohaco|roldan|fontela|magali|mauricio-san-roman|"
    r"mariano-gonzalez")


def link(x, titulo):
    url = x["fuente_url"]
    if x["link_publicable"] != "Sí" or not url:
        return None
    if "omitid" in (titulo or "").lower() or NOMBRES_EN_LINKS.search(url.lower()):
        return None
    return url


# Referencias de calle y barrio dentro de los textos (misma limpieza que el prototipo): la sección
# es un estudio de conjunto, no un mapa de casos.
CALLES = [
    (r"\s+en\s+plena\s+(?:calle|avenida|av\.)\s+\d{1,4}", " en la vía pública"),
    (r"\s+en\s+calles\s+\d{1,4}\s+y\s+\d{1,4}", ""),
    (r"\s*\((?:calle|avenida|av\.)\s*\d+[^)]*\)", ""),
    (r"\s+(?:en|sobre|de)\s+(?:la\s+)?(?:esquina\s+de\s+)?(?:calle|avenida|av\.)?\s*\d{1,4}\s+y\s+\d{1,4}\b", ""),
    (r"\s+(?:en\s+la\s+)?esquina\s+de\s+\d{1,4}\s+y\s+\d{1,4}", ""),
    (r"\s+(?:cerca\s+de\s+|de\s+(?:la\s+)?|en\s+(?:la\s+)?|sobre\s+(?:la\s+)?)?(?:calle|avenida|av\.)\s+\d{1,4}"
     r"(?:\s+(?:al|entre|casi)\s+\d{1,4}(?:\s+y\s+\d{1,4})?)?(?:\s+y\s+\d{1,4})?", ""),
    (r"\s+(?:del|en\s+el)\s+barrio\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)?(?:\s+\d{1,3}\b)?", ""),
    (r"\b(?!(?:19|20)\d\d\b)\d{1,4}\s+y\s+(?!(?:19|20)\d\d\b)\d{1,4}\b(?!\s+de\s+(?:enero|febrero|marzo|abril|mayo|"
     r"junio|julio|agosto|septiembre|octubre|noviembre|diciembre|20\d\d))", ""),
]

# Hechos de mayor pena (pedido de Sebastián, 15/12/2026: no alarmar, salvo con los hechos que más
# pena tienen en el Código Penal). Criterio: la figura tiene en el Código Penal una escala máxima de
# 15 años de prisión o más, según el texto actualizado (argentina.gob.ar/normativa, Ley 11.179):
#   - homicidio doloso: art. 79, ocho a veinticinco años; art. 80, perpetua;
#   - robo con armas: art. 166, inc. 2, cinco a quince años (con arma de fuego, un tercio más);
#   - abuso sexual con acceso carnal o agravado: art. 119, seis a quince y ocho a veinte años.
# La marca sale de la categoría o de la calificación que informó la fuente, no de una sentencia.
MAYOR_PENA = [
    ("Homicidio (art. 79 y 80 del Código Penal)", re.compile(r"\bhomicidio\b(?!\s+culposo)|\bfemicidio\b", re.I)),
    ("Robo con armas (art. 166, inc. 2)", re.compile(r"robo agravado por (?:el )?uso de arma|robo calificado por el uso de armas", re.I)),
    ("Abuso sexual con acceso carnal o agravado (art. 119)", re.compile(r"acceso carnal|abuso sexual agravado", re.I)),
]


def texto(v, quien, cambios):
    if v in (None, ""):
        return None
    orig = t = str(v)
    for p, r in CALLES:
        t = re.sub(p, r, t, flags=re.I)
    for p, r in NOMBRES:
        t = re.sub(p, r, t)
    t = re.sub(r"\s+([,;.:])(?=\s|$)", r"\1", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    t = re.sub(r"^\s*[:,-]\s*", "", t)
    if t != orig:
        cambios.append((quien, orig, t))
    return t


def fecha(v):
    v = fecha_excel(v)
    if isinstance(v, datetime.date):
        return v.strftime("%d-%m-%Y")
    return v or None


def a_fecha(v):
    v = fecha_excel(v)
    return v if isinstance(v, datetime.date) else None


def mayor_pena(*textos):
    t = " ".join(str(x) for x in textos if x)
    for nombre, patron in MAYOR_PENA:
        if patron.search(t):
            return nombre
    return None


def pena_hecho(categoria, calificacion):
    """Marca de un hecho: por la categoría del Ministerio Público o, en los delitos sexuales,
    por la calificación informada."""
    if categoria == "Homicidio":
        return MAYOR_PENA[0][0]
    if categoria == "Robo agravado por uso de arma":
        return MAYOR_PENA[1][0]
    if categoria and "integridad sexual" in categoria and MAYOR_PENA[2][1].search(calificacion or ""):
        return MAYOR_PENA[2][0]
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

    fuentes = collections.defaultdict(list)
    for x in tabla(hojas, "Fuentes"):
        if str(x["id_hecho"]).startswith("EJEMPLO"):
            continue
        t = texto(x["fuente_titulo"], x["id_hecho"] + " título", cambios)
        fuentes[x["id_hecho"]].append({
            "medio": x["fuente_nombre"], "fecha": fecha(x["fecha_publicacion"]), "titulo": t,
            # Link oculto si la dirección nombra a alguien o da un domicilio (ver link()).
            "url": link(x, t),
        })

    hechos = []
    for x in tabla(hojas, "Hechos"):
        if x["estado_carga"] not in ("Verificado", "Borrador") or x["mes_computo"] not in MESES:
            continue
        i = x["id_hecho"]
        t = texto(x["fuente_titulo"], i + " título", cambios)
        fs = fuentes.get(i) or [{
            "medio": x["fuente_nombre"], "fecha": fecha(x["fecha_publicacion"]), "titulo": t, "url": link(x, t),
        }]
        calif = texto(x["calificacion_informada"], i + " calificación", cambios)
        hechos.append({
            "id": i, "verificado": x["estado_carga"] == "Verificado",
            "fecha": fecha(x["fecha_hecho"]), "exacta": x["fecha_hecho_precision"] == "Día exacto",
            "desde": fecha(x["fecha_desde"]), "hasta": fecha(x["fecha_hasta"]),
            "criterio": x["fecha_criterio"], "mes": x["mes_computo"],
            "partido": x["partido"], "localidad": x["localidad"],
            "categoria": x["categoria_mpba"], "bien": x["bien_juridico"],
            "secundarios": texto(x["delitos_secundarios"], i + " secundarios", cambios),
            "calificacion": calif, "modalidad": x["modalidad"], "grado": x["grado"], "arma": x["arma"],
            "genero": x["contexto_violencia_genero"], "aprehendidos": x["cantidad_aprehendidos"],
            "descripcion": texto(x["descripcion_breve"], i + " descripción", cambios),
            "fuero": x["fuero"], "ufi": x["ufi_interviniente"], "estado_procesal": x["estado_procesal"],
            "serie": x["codigo_serie"], "robo_prensa": x["robo_prensa_sin_confirmar"],
            "mayor_pena": pena_hecho(x["categoria_mpba"], calif),
            "fuentes": fs,
        })
    novedades = []
    for x in tabla(hojas, "Novedades_causas"):
        f = a_fecha(x["fecha_publicacion"])
        if not f or not (DESDE <= f <= HASTA):
            continue
        i = x["id_novedad"]
        caso = texto(x["caso"], i + " caso", cambios)
        informa = texto(x["que_informa"], i + " informa", cambios)
        titulo = texto(x["titulo"], i + " título", cambios)
        novedades.append({
            "id": i, "caso_id": x["codigo_caso"], "id_hecho": x["id_hecho"], "caso": caso,
            "partido": x["partido"], "fecha": fecha(f), "medio": x["medio"],
            "titulo": titulo, "informa": informa,
            "estado": texto(x["estado_procesal_informado"], i + " estado", cambios), "ufi": x["ufi_o_juzgado"],
            "url": link(x, titulo),
            "mayor_pena": mayor_pena(caso, informa),
        })

    categorias = [{"bien": r["bien_juridico"], "categoria": r["categoria_mpba"]}
                  for r in tabla(hojas, "Lista_Categorias") if r.get("categoria_mpba")]

    # Control final: ningún nombre de la lista puede quedar en lo publicado.
    publicado = json.dumps([hechos, novedades], ensure_ascii=False)
    for p, _ in NOMBRES:
        m = re.search(p, publicado)
        if m:
            sys.exit(f"Quedó un nombre en el texto publicado: {m.group(0)}")
    for f in [f for h in hechos for f in h["fuentes"]] + novedades:
        if f["url"] and NOMBRES_EN_LINKS.search(f["url"].lower()):
            sys.exit(f"Quedó un nombre en un link publicado: {f['url']}")
    ocultos = sum(1 for h in hechos for f in h["fuentes"] if not f["url"]) + sum(1 for n in novedades if not n["url"])
    aviso(f"Links no publicados (nombre o domicilio en la dirección): {ocultos}")

    datos = {
        "generado": datetime.date.today().strftime("%d-%m-%Y"),
        "periodo": {"desde": DESDE.strftime("%d-%m-%Y"), "hasta": HASTA.strftime("%d-%m-%Y"), "meses": MESES},
        "hechos": hechos, "novedades": novedades, "categorias": categorias,
    }
    escribir_json(SITIO_DATOS / "seguridad.json", datos, compacto=True)
    v = sum(h["verificado"] for h in hechos)
    aviso(f"{len(hechos)} hechos ({v} verificados) y {len(novedades)} novedades -> docs/datos/seguridad.json")
    for q, a, b in cambios:
        print("---", q, "\n  antes:", a, "\n  ahora:", b)


if __name__ == "__main__":
    main()
