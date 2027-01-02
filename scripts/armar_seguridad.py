"""Arma docs/datos/seguridad.json, los datos de la sección "Datos públicos sobre la seguridad"
(pedido del Observatorio, 15/12/2026).

Uso:  python3 scripts/armar_seguridad.py RUTA_DE_LA_CARGA.xlsx

La carga es la planilla del relevamiento de hechos delictivos publicados en la prensa del
departamento judicial Necochea (partidos de Necochea, Lobería y San Cayetano), con el esquema v4.
La planilla NO va al repositorio: tiene domicilios y notas internas que el sitio no publica.
Este script saca solo lo que la sección muestra y deja afuera, por regla del proyecto:
  - domicilios, barrios, calles, coordenadas, observaciones internas;
  - nombres de personas (decisión del Observatorio, 15/12/2026: "no publicamos nombres porque esta no
    es una página para andar juzgando personas"). Los títulos de las notas son de los medios y a
    veces nombran a alguien: el nombre se reemplaza por "[nombre omitido]" (lista NOMBRES, abajo).
Al sumar un mes, revisar los títulos nuevos y completar NOMBRES antes de publicar: el script frena
si encuentra en el texto publicado un nombre de la lista.

Fuera de la planilla, el script solo calcula la marca "mayor pena" (ver MAYOR_PENA).
"""

import base64
import collections
import datetime
import json
import re
import os
import sys

from comun import SITIO_DATOS, aviso, escribir_json
from leer_xlsx import fecha_excel, leer_xlsx
from resguardo import resguardar

# Período publicado: los meses ya cerrados y revisados del relevamiento.
MESES = ["01-2026", "02-2026", "03-2026", "04-2026", "05-2026", "06-2026", "07-2026", "08-2026", "09-2026", "10-2026", "11-2026", "12-2026"]
DESDE, HASTA = datetime.date(2026, 1, 1), datetime.date(2026, 12, 31)
# Diciembre está abierto: las notas se leyeron hasta LEIDO (01-01-2027 a las 13:55) y la página lo aclara (pedido del
# 21-12-2026), porque después pueden salir notas sobre hechos de diciembre.
LEIDO = datetime.date(2027, 1, 1)
PARCIAL = {"mes": "12-2026", "hasta": LEIDO.strftime("%d-%m-%Y")}

# Hechos que la planilla da por verificados, pero cuya segunda fuente (Dray fotos) repite casi igual el título de
# la primera: no son dos fuentes independientes, así que se publican sin verificar (decisión del Observatorio,
# 23/12/2026; es la misma regla que ya usaba la base de siniestros viales, DATOS.md sección 39).
SEGUNDA_FUENTE_REPETIDA = {"NEC-2026-0113", "NEC-2026-0121", "NEC-2026-0159", "NEC-2026-0247"}

# Nombres de personas que aparecen en títulos o textos copiados de los medios (decisión del Observatorio,
# 19/12/2026: la lista NO va al repositorio, que es público; los patrones llevan nombres reales).
# Se lee de un archivo local, nombres_omitidos.json, junto a la planilla (o la ruta de la variable de
# entorno NOMBRES_OMITIDOS): una lista de pares [patrón, reemplazo], por ejemplo
#   [["\\bCaso Perez\\b", "Caso [nombre omitido]"], ["\\b(?:Perez|Gomez)\\b", "[nombre omitido]"]]
NOMBRES = []


def cargar_nombres(planilla):
    ruta = os.environ.get("NOMBRES_OMITIDOS") or os.path.join(os.path.dirname(os.path.abspath(planilla)), "nombres_omitidos.json")
    if not os.path.exists(ruta):
        sys.exit(f"Falta la lista de nombres a omitir: {ruta}. No va al repositorio; ver el comentario de NOMBRES.")
    with open(ruta, encoding="utf-8") as f:
        NOMBRES[:] = [(p, r) for p, r in json.load(f)]

# Links a las notas (decisión del Observatorio, 15/12/2026: "Vos enlazá el link directamente a cada medio,
# pero sin publicar el link entero visible"). Muchas direcciones llevan el nombre de una persona o un
# domicilio, así que la dirección no se publica en texto: va codificada (base64) en el campo "enlace" y
# la página la abre al tocar el título o el medio, sin mostrarla. No es un secreto, solo evita que la
# dirección se lea en la página, en el archivo o en los buscadores.
def link(x):
    url = (x["fuente_url"] or "").strip()
    if not re.match(r"https?://", url):
        return None
    return base64.b64encode(url.encode("utf-8")).decode("ascii")


# Referencias de calle y barrio dentro de los textos (misma limpieza que el prototipo): la sección
# es un estudio de conjunto, no un mapa de casos.
CALLES = [
    # Cuadra escrita con una coma o como "zona" ("en calle 83, entre 80 y 82", "zona 54 entre 79 y 81") y dos zonas
    # que son nombres de barrio (corrección del 31/12/2026).
    (r"\s+en\s+(?:calle|avenida|av\.?)\s+\d{1,4}\s*,\s+entre\s+\d{1,4}\s+y\s+\d{1,4}\b", ""),
    (r",?\s+zona\s+\d{1,4}\s+entre\s+\d{1,4}\s+y\s+\d{1,4}\b", ""),
    (r"\s+en\s+(?:la\s+)?zona\s+(?:de\s+los\s+naranjos|fonavi)\b", ""),
    (r"\s+en\s+plena\s+(?:calle|avenida|av\.)\s+\d{1,4}", " en la vía pública"),
    (r"\s+en\s+calles\s+\d{1,4}\s+y\s+\d{1,4}", ""),
    (r"\s*\((?:calle|avenida|av\.)\s*\d+[^)]*\)", ""),
    # Una cantidad ("de 60 y 58 años", "entre 3 y 4 metros") no es una esquina: se deja (corrección del 21/12/2026).
    (r"\s+(?:en|sobre|de)\s+(?:la\s+)?(?:esquina\s+de\s+)?(?:calle|avenida|av\.)?\s*(?!(?:19|20)\d\d\b)\d{1,4}\s+y\s+(?!(?:19|20)\d\d\b)\d{1,4}\b(?!-\d)(?!\s+(?:años|meses|días|horas|minutos|metros|kilos|kilómetros|gramos|cm|centímetros|veces))(?:\s+bis\b)?", ""),
    (r"\s+(?:en\s+la\s+)?esquina\s+de\s+\d{1,4}\s+y\s+\d{1,4}", ""),
    # "Av" sin punto y una esquina con la segunda calle nombrada ("Avenida 75 y calle 102") también son
    # referencias de calle (corrección del 22/12/2026).
    (r"\s+(?:cerca\s+de\s+|de\s+(?:la\s+)?|en\s+(?:la\s+)?|sobre\s+(?:la\s+)?)?(?:calle|avenida|av\.?)\s+\d{1,4}(?:\s+bis\b)?"
     r"(?:\s+(?:al|entre|casi)\s+\d{1,4}(?:\s+y\s+\d{1,4})?)?(?:\s+y\s+(?:(?:calle|avenida|av\.?)\s+)?\d{1,4}(?:\s+bis\b)?)?\b", ""),
    # El nombre del barrio va con mayúscula: sin eso, la limpieza se llevaba también la palabra siguiente
    # ("a tiros en el barrio Fonavi con tres apresados"). También hay barrios que empiezan con un número ("53 Viviendas").
    (r"(?:\s+en\s+(?:la\s+)?zona)?\s+(?:del?|en(?:\s+el)?)\s+barrio\s+(?:\d{1,3}\s+Viviendas|9\s+de\s+Julio|(?-i:[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)?)(?:\s+\d{1,3}\b)?)", ""),
    # Esquinas sin la palabra "calle" y la única calle con nombre propio que apareció (corrección del 22/12/2026).
    (r"\s+(?:de|en)\s+\d{1,3}\s+(?:casi|entre)\s+\d{1,3}(?:\s+y\s+\d{1,3})?\b(?!\s+(?:años|personas))", ""),
    (r"\b(comercio|local)\s+de\s+\d{1,3}\s*$", r"\1"),
    (r"\s+en\s+la\s+diagonal\s+San\s+Martín\b", ""),
    (r"\s+en\s+el\s+fonavi\b", ""),
    # Un barrio al comienzo del título ("Barrio Parque: delincuentes...") o con otra preposición ("en vilo al
    # barrio Banco Provincia", "hacia el barrio 9 de Julio"): queda solo la palabra barrio (corrección del 22/12/2026).
    (r"^barrio\s+(?:9\s+de\s+Julio|(?-i:[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)?))\s*:", ":"),
    (r"\b(al|(?:hacia|por)\s+el)\s+barrio\s+(?:9\s+de\s+Julio|(?-i:[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)?))", r"\1 barrio"),
    # Una dirección al comienzo del título ("Calle 90 al 1200: un hombre...").
    (r"^(?:calle|avenida|av\.?)\s+\d{1,4}(?:\s+bis)?(?:\s+(?:al|y|entre)\s+\d{1,4}(?:\s+y\s+\d{1,4})?)?(?:\s+de\s+Necochea)?\s*:", ":"),
    # Tampoco son esquinas los artículos de una ley ("arts. 72 y 74", "leyes 10.606 y 11.405") ni los días
    # de una fecha ("22 y 23-09-2026"), ni un horario ("entre 8:30 y 10:30").
    (r"(?<![\d.:])(?<!arts\.\s)(?<!art\.\s)(?<!artículos\s)(?<!,\s)(?<!inc\.\s)\b(?!(?:19|20)\d\d\b)\d{1,4}\s+y\s+(?!(?:19|20)\d\d\b)\d{1,4}\b(?![-.:]\d)(?!\s+(?:años|meses|días|horas|minutos|metros|kilos|kilómetros|gramos|cm|centímetros|veces))(?!\s+de\s+(?:enero|febrero|marzo|abril|mayo|"
     r"junio|julio|agosto|septiembre|octubre|noviembre|diciembre|20\d\d))", ""),
]

# Hechos de mayor pena (pedido del Observatorio, 15/12/2026: no alarmar, salvo con los hechos que más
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


# La planilla marca así los títulos que se armaron desde la dirección porque la nota no abrió. La marca no se
# publica: antes de publicar, comprobar cada título en el medio (los tres de diciembre se comprobaron el 31/12/2026).
RECONSTRUIDO = " (título reconstruido desde la dirección)"

# Expresiones de trabajo de la planilla que en la página no se entienden.
INTERNAS = [("Repite lo ya cargado de ", "Repite lo que ya informaron ")]


def texto(v, quien, cambios):
    if v in (None, ""):
        return None
    orig = t = str(v)
    t = t.replace(RECONSTRUIDO, "")
    for a, b in INTERNAS:
        t = t.replace(a, b)
    for p, r in CALLES:
        t = re.sub(p, r, t, flags=re.I)
    for p, r in NOMBRES:
        t = re.sub(p, r, t)
    # Sin el nombre del barrio, "huyeron hacia el barrio." queda colgado: se saca entero (corrección del 23/12/2026).
    t = re.sub(r"\s+(?:hacia|en|del?)\s+el\s+barrio(?=\s*[.;,]|\s*$)", "", t) if t != orig else t
    t = re.sub(r"\s+([,;.:])(?=\s|$)", r"\1", t)
    t = re.sub(r",+([.;])", r"\1", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    if re.match(r"\s*[:,-]", t):
        t = re.sub(r"^\s*[:,-]\s*", "", t)
        t = t[:1].upper() + t[1:]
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
    """Marca de un hecho: por la categoría del Ministerio Público Fiscal de la provincia (MPBA) o, en los delitos sexuales,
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
    cargar_nombres(sys.argv[1])
    hojas = leer_xlsx(sys.argv[1])
    cambios = []

    fuentes = collections.defaultdict(list)
    for x in tabla(hojas, "Fuentes"):
        if str(x["id_hecho"]).startswith("EJEMPLO"):
            continue
        t = texto(x["fuente_titulo"], x["id_hecho"] + " título", cambios)
        fuentes[x["id_hecho"]].append({
            "medio": x["fuente_nombre"], "fecha": fecha(x["fecha_publicacion"]), "titulo": t,
            "enlace": link(x),
        })

    hechos = []
    for x in tabla(hojas, "Hechos"):
        # La página cuenta la violencia de género solo con "Sí": otro valor quedaría afuera sin avisar (pasó con un 1).
        if x["contexto_violencia_genero"] not in ("Sí", "No", "Sin dato", None, ""):
            sys.exit(f"{x['id_hecho']}: contexto_violencia_genero = {x['contexto_violencia_genero']!r}, se espera Sí, No o Sin dato")
        if x["estado_carga"] not in ("Verificado", "Borrador") or x["mes_computo"] not in MESES:
            continue
        i = x["id_hecho"]
        t = texto(x["fuente_titulo"], i + " título", cambios)
        fs = fuentes.get(i) or [{
            "medio": x["fuente_nombre"], "fecha": fecha(x["fecha_publicacion"]), "titulo": t, "enlace": link(x),
        }]
        calif = texto(x["calificacion_informada"], i + " calificación", cambios)
        hechos.append({
            "id": i, "verificado": x["estado_carga"] == "Verificado" and i not in SEGUNDA_FUENTE_REPETIDA,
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
            "enlace": link(x),
            "mayor_pena": mayor_pena(caso, informa),
        })

    categorias = [{"bien": r["bien_juridico"], "categoria": r["categoria_mpba"]}
                  for r in tabla(hojas, "Lista_Categorias") if r.get("categoria_mpba")]

    # Víctimas menores de edad en delitos sexuales: cuentan, pero sin relato ni enlace (resguardo.py).
    hechos, novedades, resguardo, avisos = resguardar(hechos, novedades)
    for a in avisos:
        aviso(a)

    # Control final: ningún nombre de la lista puede quedar en lo publicado.
    publicado = json.dumps([hechos, novedades], ensure_ascii=False)
    for p, _ in NOMBRES:
        m = re.search(p, publicado)
        if m:
            sys.exit(f"Quedó un nombre en el texto publicado: {m.group(0)}")
    # Ninguna dirección puede quedar en texto plano en lo publicado.
    if re.search(r"https?://", publicado):
        sys.exit("Quedó una dirección en texto plano en lo publicado")
    sin = sum(1 for h in hechos for f in h["fuentes"] if not f["enlace"]) + sum(1 for n in novedades if not n.get("resguardo") and not n["enlace"])
    aviso(f"Notas sin link en la planilla: {sin}")

    datos = {
        "generado": datetime.date.today().strftime("%d-%m-%Y"),
        "periodo": {"desde": DESDE.strftime("%d-%m-%Y"), "hasta": HASTA.strftime("%d-%m-%Y"), "meses": MESES, "parcial": PARCIAL},
        "hechos": hechos, "novedades": novedades, "categorias": categorias, "resguardo": resguardo,
    }
    escribir_json(SITIO_DATOS / "seguridad.json", datos, compacto=True)
    v = sum(h["verificado"] for h in hechos)
    aviso(f"{len(hechos)} hechos ({v} verificados) y {len(novedades)} novedades -> docs/datos/seguridad.json")
    for q, a, b in cambios:
        print("---", q, "\n  antes:", a, "\n  ahora:", b)


if __name__ == "__main__":
    main()
