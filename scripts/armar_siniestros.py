"""Arma docs/datos/siniestros.json, los datos de la página "Datos sobre seguridad vial" (seguridad-vial.html)
(pedido del Observatorio, 15/12/2026: relevar los accidentes de tránsito de julio a hoy, "Capa aparte").

Uso:  python3 scripts/armar_siniestros.py RUTA_DE_LA_PLANILLA.xlsx

Desde el 21/12/2026 la planilla es la anual, siniestros_viales_2026.xlsx (hojas Siniestros, Notas y
Nombres): une la de enero a junio (códigos SV-2026-S1-…) con la de julio a diciembre (SV-2026-…), solo con
lo ocurrido en el partido de Necochea. Antes era siniestros_viales_jul_dic_2026.xlsx. No va al repositorio:
tiene la esquina o el kilómetro de cada siniestro y los nombres, que el sitio no publica.

Alcance de la página: el 16/12/2026 el Observatorio pidió el partido de Necochea más los siniestros de fuera con
traslado a hospitales del partido o recursos con base en él; el 21/12/2026 decidió dejar solo el partido de
Necochea ("Sacá los 4"). Los demás siguen en la planilla y no se publican.
Marca penal por el resultado informado: con fallecidos, homicidio culposo (art. 84 bis del Código Penal);
con heridos, lesiones culposas (art. 94 bis); ambos incorporados por la Ley 27.347.

Es una capa aparte de la base de delitos: no se suma a sus totales. Allí los siniestros viales entran
solo si hubo fiscalía o denuncia (regla v3, 12/12/2026); acá entran todos los publicados. Cuando un
siniestro también está en la base de delitos, se anota su código y no se cuenta dos veces.

Mismas reglas que scripts/armar_seguridad.py, del que se toman la limpieza de calles y nombres y la
codificación de los links: sin nombres de personas, sin domicilios ni esquinas, sin la dirección de la
nota escrita en texto plano. Los registros con resguardo de identidad (regla de CLAUDE.md, lista SINIESTROS de
scripts/resguardo.py) cuentan en los totales, pero salen sin relato, notas, localidad ni día.
"""

import collections
import datetime
import json
import re
import sys

from armar_seguridad import NOMBRES, link, texto
from comun import SITIO_DATOS, aviso, escribir_json
from leer_xlsx import fecha_excel, leer_xlsx
from resguardo import resguardar_siniestros

DESDE = datetime.date(2026, 1, 1)
# Último día relevado en los medios. La página muestra esta fecha y no la del último siniestro publicado, que
# puede ser anterior: si después no hubo ninguno, también es un dato. Se actualiza con cada carga.
HASTA_RELEVADO = datetime.date(2026, 12, 31)
# Con True, el último mes sigue abierto aunque HASTA_RELEVADO sea su último día: la página lo marca como provisorio y
# no lo compara con otros meses. El año 2026 se cerró y revisó el 01/01/2027.
ULTIMO_MES_ABIERTO = False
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


def titulo_entero(t):
    """Lo que la limpieza de esquinas deja colgado al final de un título de julio a diciembre ("Volcó un camión y",
    "uno frente al Municipio y otro"): se saca la "y" suelta y se marca el corte con puntos suspensivos."""
    return re.sub(r"\b(y otr[oa])$", r"\1…", re.sub(r"\s+y$", "", t)) if t else t


def limpio(v, quien, cambios):
    if v not in (None, ""):
        # "en avenida 58 y calle 65": la limpieza general dejaría "y calle 65" suelto.
        v = re.sub(r"\s+(?:en|sobre)\s+(?:la\s+)?(?:avenida|av\.)\s*\d{1,4}\s+y\s+(?:calle\s+)?\d{1,4}", "", str(v), flags=re.I)
        # "en Diagonal San Martín y calle 18", "en Diagonal y 18": la limpieza general no conoce las diagonales.
        v = re.sub(r"\s+(?:en|sobre)\s+(?:la\s+)?diagonal(?:\s+San Mart[ií]n)?(?:\s+y\s+(?:calle\s+)?\d{1,4})?(?![\wáéíóúñ])", "", v, flags=re.I)
        v = re.sub(r"\s+en la intersecci[oó]n de (?:las\s+)?calles\s+\d{1,4}\s+y\s+\d{1,4}", "", v, flags=re.I)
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


# Alcance (decisión del Observatorio, 21/12/2026: "Sacá los 4"): solo lo ocurrido en el partido de Necochea. Ya no
# entran los de otro partido o de partido sin confirmar con traslado a Necochea o recursos con base en el partido
# (regla del 16/12/2026), que la planilla anual pasó a su hoja Sacados. El diccionario queda vacío a propósito.
FUERA_CON_NECOCHEA = {}
LOCALIDAD_WEB = {}


# --- Enero a junio (códigos SV-2026-S1-…) ---------------------------------------------------------------
# Esa planilla se armó con notas de trabajo en la descripción ("Lugar: …", "DUDOSO", "solo Ahora") y con los
# vehículos escritos a mano. Lo que se publica pasa por estas funciones.
# Vehículos de la planilla de enero a junio, escritos a mano y a veces con la marca: se llevan a las mismas
# categorías que julio a diciembre (Auto, Moto, Camioneta, Camión, Utilitario, Bicicleta, Cuatriciclo, Peatón).
CLAVES = [
    ("Peatón", r"peat[oó]n|peatona|corredor"),
    ("Bicicleta", r"bicicleta"),
    ("Cuatriciclo", r"cuatriciclo"),
    ("Utilitario", r"utilitario|fiorino|kangoo"),
    ("Camión", r"cami[oó]n\b|acoplado"),
    ("Camioneta", r"camioneta|hilux|amarok|ecosport|duster|rav4|cr-v|tracker|patriot|estanciera"),
    ("Moto", r"\bmotos?\b|motomel|zanella|gilera|honda (?:wave|xr)|yamaha|benelli|ktm|keller|mondial"),
    ("Auto", r"\bautos?\b|taxi|rem[ií]s|patrullero|peugeot|fiat|renault|chevrolet|\bvw\b|toyota (?:yaris|corolla)|ford|citro[eë]n"),
]
NUM = {"dos": 2, "tres": 3}


def vehiculos_s1(texto):
    """Lista de categorías y cantidad de vehículos (la cantidad cuenta los que no tienen categoría)."""
    t = str(texto or "").strip()
    if t.lower() == "dos vehículos":
        return [], 2
    if t.lower() in ("", "-", "sin dato"):
        return [], 0
    # "Moto, Moto, Moto (dos de Tránsito)": el paréntesis aclara, no suma.
    t = re.sub(r"\([^)]*\)", "", t)
    out, sin_categoria = [], 0
    for parte in re.split(r",\s*|\s+y\s+", t):
        p = parte.strip().lower()
        if not p:
            continue
        m = re.match(r"(dos|tres)\s+(.*)", p)
        n, p2 = (NUM[m.group(1)], m.group(2)) if m else (1, p)
        # Cada categoría cuenta una vez por parte, en el orden en que aparece ("moto ... atropella a peatona").
        hallados = sorted((m.start(), cat) for cat, rx in CLAVES for m in [re.search(rx, p2)] if m)
        vistos = []
        for _, cat in hallados:
            if cat not in vistos:
                vistos.append(cat)
        # La marca sola no hace un auto si la parte ya dice otro vehículo ("camioneta Chevrolet", "Fiat Fiorino").
        if len(vistos) > 1 and "Auto" in vistos and not re.search(r"\bautos?\b|taxi|rem[ií]s|patrullero", p2):
            vistos.remove("Auto")
        for cat in vistos:
            out += [cat] * n
        if not vistos and "vehícul" in p2:
            sin_categoria += n
    return out, len(out) + sin_categoria

VEHICULOS_WEB = {"SV-2026-S1-146": (["Camioneta"], 1)}  # la planilla dice "-"; las notas hablan de una camioneta

RESUMEN_13 = "Uno de los trece siniestros viales de un mismo jueves que resumió una nota de Diario Necochea."
# Descripciones de enero a junio que eran solo notas de trabajo o quedaban vacías: texto para la web escrito con
# lo que dicen la planilla y los títulos de sus notas, sin la ubicación.
DESCRIPCION_S1 = {
    "SV-2026-S1-006": "Un auto perdió el control en reversa, cruzó la avenida y chocó contra un árbol; sin heridos.",
    "SV-2026-S1-010": "Una camioneta y una bicicleta chocaron; el ciclista resultó herido.",
    "SV-2026-S1-017": "Dos autos chocaron y uno volcó durante la madrugada; una mujer fue trasladada al hospital.",
    "SV-2026-S1-025": "Una moto y un auto chocaron; dos personas resultaron heridas.",
    "SV-2026-S1-033": "Una moto embistió a un adolescente que iba en bicicleta y el motociclista se fue sin asistirlo.",
    "SV-2026-S1-034": "Una motociclista resultó herida y su moto fue secuestrada por falta de papeles.",
    "SV-2026-S1-043": "Un remís y un auto chocaron. " + RESUMEN_13,
    "SV-2026-S1-044": "Una moto y una camioneta chocaron en Quequén; una persona resultó herida. " + RESUMEN_13,
    "SV-2026-S1-065": "Un motociclista seguido por agentes de Tránsito pateó la moto de una inspectora, provocó la caída de dos agentes y se fue; intervino la UFI 3.",
    "SV-2026-S1-073": "Dos autos chocaron de costado y uno volcó.",
    "SV-2026-S1-074": "Una moto chocó con un auto que giraba; una persona resultó herida.",
    "SV-2026-S1-075": "Un auto se despistó en la Ruta 227, a pocos kilómetros del acceso a la ciudad; sin heridos.",
    "SV-2026-S1-078": "Un motociclista mordió el cordón, cayó al pavimento y fue hospitalizado.",
    "SV-2026-S1-103": "Un auto chocó contra un vehículo estacionado y su conductor dio positivo en el control de alcoholemia; le secuestraron el auto.",
    "SV-2026-S1-104": "Una camioneta y una moto chocaron sin heridos en el Puente Colgante; en la moto, que tenía pedido de secuestro, se encontró droga.",
    "SV-2026-S1-121": "Una moto y un auto chocaron; el motociclista fue trasladado al Hospital Ferreyra.",
    # Cuenta como siniestro por decisión del Observatorio (01/01/2027); el texto dice de quién es cada versión.
    # La causa se sumó el 02/01/2027; la simulación va atribuida a los medios, porque no hay imputación informada.
    "SV-2026-S1-128": "Un auto embistió a un peatón, que fue llevado al hospital y quedó fuera de peligro. El conductor se fue y la Policía lo localizó; dijo que el peatón se le abalanzó y que temió un robo. La Fiscalía inició una causa por lesiones culposas, sin medidas restrictivas contra él, y el auto fue secuestrado para pericias. El 03-05-2026, TSN Necochea, 2262 y Diario Necochea informaron que, según las cámaras, el peatón se habría lanzado contra el auto. 2262 agregó que los investigadores no descartan un accidente simulado para reclamarle al seguro, algo que tiene que determinar la Fiscalía. Diario Necochea lo dio por determinado. No encontramos novedades posteriores.",
    "SV-2026-S1-145": "Una camioneta atropelló a un corredor cerca del camping y se fue; después fue secuestrada.",
    "SV-2026-S1-146": "Una camioneta chocó contra una vivienda; una persona resultó herida.",
    "SV-2026-S1-166": "Una moto y un auto chocaron; el motociclista resultó herido.",
}
PARES = {"moto": "una moto", "auto": "un auto", "camioneta": "una camioneta", "utilitario": "un utilitario",
         "camión": "un camión", "remís": "un remís", "bicicleta": "una bicicleta", "taxi": "un taxi"}
MARCAS_DE_TRABAJO = r"Lugar:|DUDOSO|Revisar|Ítem de nota|[≈=]>?|solo (?:Ahora|NQ|DN|TSN|Ecos)|pub real|lastmod|\?\)"


# Lo que la limpieza de esquinas deja roto en los títulos de enero a junio ("en la esquina y", "Ruta 86 y").
ARREGLOS_S1 = [
    (r"\s+en la esquina(?: de las avenidas)?(?: y\b|$)", ""), (r"\s+en la (?:esquina|intersección) de las avenidas\b", ""),
    (r"\s+y(?=:)", ""), (r"\s+y$", ""), (r"cruzó la hasta", "cruzó la avenida hasta"), (r"poste de luz bis", "poste de luz"),
    (r"carga Quequén", "carga en Quequén"), (r"Operativo vial el vuelco", "Operativo vial por el vuelco"),
    (r"camión de Quequén", "camión en Quequén"), (r"tras un choque y Ruta, en Necochea", "tras un choque en Necochea"),
    (r"^Accidente y el playón", "Accidente en el playón"), (r", donde no hubo heridos se produjo$", ", sin heridos"),
]


def arreglar_s1(t):
    if not t:
        return t
    for a, b in ARREGLOS_S1:
        t = re.sub(a, b, t)
    return t


def descripcion_s1(c, v):
    if c in DESCRIPCION_S1:
        return DESCRIPCION_S1[c]
    if "Ítem de nota resumen" in str(v or ""):
        return RESUMEN_13
    t = re.sub(r"\s*Lugar(?: sin dato)?[:.].*$", "", str(v or "")).strip()
    # "Choque moto-auto." -> "Choque entre una moto y un auto."
    t = re.sub(r"\b(\w+)-(\w+)\b", lambda m: f"entre {PARES[m[1].lower()]} y {PARES[m[2].lower()]}"
               if m[1].lower() in PARES and m[2].lower() in PARES else m[0], t)
    if not t.strip(" ."):
        return None
    return t if t.endswith(".") else t + "."


def titulo_s1(t, por_enlace, enlace):
    """Títulos de notas de enero a junio: sin marcas de trabajo; "(misma)" y los cortados con "..." se completan
    con el título que la planilla da para el mismo enlace."""
    t = re.sub(r"\s*\(título tomado del enlace\)$", "", str(t or "")).strip()
    t = re.sub(r"\s*\((?:[íi]tem\s*\d+|[ab])\)$", "", t).strip()
    if t == "(misma)" or t.endswith("..."):
        completo = por_enlace.get(enlace)
        if completo:
            return completo
        return None if t == "(misma)" else t[:-3].rstrip() + "…"
    return t


def penal(x, n_vehiculos):
    """Figura penal que corresponde al resultado informado, o None si no hubo heridos ni fallecidos."""
    if numero(x["fallecidos"]):
        figura = "Homicidio culposo"
    elif numero(x["heridos"]):
        figura = "Lesiones culposas"
    else:
        return None, False
    # Un solo vehículo y sin peatón: si la única persona herida o fallecida es quien manejaba, no hay delito,
    # y la nota no siempre lo aclara. Se muestra como "a confirmar".
    a_confirmar = x["tipo_siniestro"] != "Atropello de peatón" and n_vehiculos <= 1
    return figura, a_confirmar


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    hojas = leer_xlsx(sys.argv[1])
    cambios = []

    filas_notas = tabla(hojas, "Notas")
    # Título completo de cada enlace, para las notas de enero a junio anotadas como "(misma)" o cortadas.
    por_enlace = {}
    for x in filas_notas:
        t = titulo_s1(x["titulo"], {}, None)
        previo = por_enlace.get(x["link_completo"])
        # Un título entero gana a uno cortado ("…") del mismo enlace.
        if t and x["link_completo"] and (previo is None or (previo.endswith("…") and not t.endswith("…"))):
            por_enlace[x["link_completo"]] = t
    notas = collections.defaultdict(list)
    for x in filas_notas:
        c = x["codigo"]
        titulo = titulo_s1(x["titulo"], por_enlace, x["link_completo"]) if "-S1-" in c else x["titulo"]
        notas[c].append({
            "medio": x["medio"], "fecha": fecha(x["fecha_publicacion"]),
            "titulo": arreglar_s1(limpio(titulo, c + " título", cambios)) if "-S1-" in c else titulo_entero(limpio(titulo, c + " título", cambios)),
            "enlace": link({"fuente_url": x["link_completo"]}),
            # Julio a diciembre dice "nota" o "seguimiento"; enero a junio, "Principal", "Misma cobertura…",
            # "Seguimiento", etc.
            "seguimiento": str(x["tipo_nota"] or "").strip().lower() == "seguimiento",
        })

    siniestros, meses, afuera = [], set(), []
    for x in tabla(hojas, "Siniestros"):
        c = x["codigo"]
        if x["partido"] != "Necochea" and c not in FUERA_CON_NECOCHEA:
            afuera.append(c)
            continue
        mes = x["mes_computo"]
        meses.add(mes)
        hecho, desde, hasta = fecha(x["fecha_hecho"]), fecha(x["fecha_desde"]), fecha(x["fecha_hasta"])
        delitos = [d.strip() for d in str(x["en_base_delitos"] or "").split(",") if d.strip().startswith("NEC-")]
        loc = LOCALIDAD_WEB[c] if c in LOCALIDAD_WEB else LOCALIDADES.get(x["localidad"], x["localidad"])
        ns = sorted(notas.get(c, []), key=lambda n: (n["seguimiento"], (n["fecha"] or "")[6:] + (n["fecha"] or "")[3:5] + (n["fecha"] or "")[:2]))
        if not ns:
            sys.exit(f"{c} no tiene notas en la hoja Notas")
        if "-S1-" in c:
            vehiculos, n_vehiculos = VEHICULOS_WEB.get(c) or vehiculos_s1(x["vehiculos"])
            descripcion = descripcion_s1(c, x["descripcion_breve"])
        else:
            vehiculos = [v.strip() for v in str(x["vehiculos"] or "").split(",") if v.strip() and v.strip() != "Sin dato"]
            n_vehiculos = len(vehiculos)
            descripcion = DESCRIPCION_WEB.get(c) or limpio(x["descripcion_breve"], c + " descripción", cambios)
        if descripcion and "-S1-" in c and c not in DESCRIPCION_S1:
            descripcion = limpio(descripcion, c + " descripción", cambios)
        if descripcion and re.search(MARCAS_DE_TRABAJO, descripcion):
            sys.exit(f"{c}: quedó una nota de trabajo en la descripción: {descripcion}")
        figura, a_confirmar = penal(x, n_vehiculos)
        siniestros.append({
            "id": c, "verificado": x["verificado"] == "Sí",
            "fecha": hecho or hasta, "exacta": bool(hecho), "desde": desde, "hasta": hasta,
            "criterio": x["fecha_criterio"], "conocimiento": fecha(x["fecha_conocimiento"]), "mes": mes,
            "partido": x["partido"], "localidad": None if loc in (None, "Sin dato") else loc,
            "zona": x["zona_general"], "tipo": x["tipo_siniestro"],
            "vehiculos": vehiculos,
            "fuera": FUERA_CON_NECOCHEA.get(c),
            "penal": figura, "penal_a_confirmar": a_confirmar,
            "heridos": numero(x["heridos"]), "graves": numero(x["heridos_graves"]), "fallecidos": numero(x["fallecidos"]),
            "fuga": x["fuga"] == "Sí", "alcohol": x["alcohol_informado"] in ("Sí", "Positivo"),
            "intervencion": x["intervencion_judicial"], "delitos": delitos,
            "descripcion": descripcion,
            "notas": ns,
        })

    # El último día se calcula antes del resguardo, que saca las fechas.
    ultimo = max(datetime.datetime.strptime(s["conocimiento"], "%d-%m-%Y").date() for s in siniestros)
    siniestros, notas_resguardo, avisos = resguardar_siniestros(siniestros)
    for a in avisos:
        aviso(a)

    # Mismos controles finales que la base de delitos: ni nombres de la lista ni direcciones en texto plano.
    publicado = json.dumps(siniestros, ensure_ascii=False)
    for p, _ in NOMBRES:
        m = re.search(p, publicado)
        if m:
            sys.exit(f"Quedó un nombre en el texto publicado: {m.group(0)}")
    if re.search(r"https?://", publicado):
        sys.exit("Quedó una dirección en texto plano en lo publicado")
    # Los nombres de la hoja Nombres de la planilla (privada) tampoco pueden aparecer en lo publicado.
    for x in tabla(hojas, "Nombres") if "Nombres" in hojas else []:
        for parte in re.split(r"\s+", str(x["nombre"] or "")):
            if len(parte) > 3 and parte[0].isupper() and re.search(r"\b" + re.escape(parte) + r"\b", publicado):
                aviso(f"Revisar: '{parte}' (hoja Nombres, {x['codigo']}) aparece en lo publicado")
    sin = sum(1 for s in siniestros for n in s["notas"] if not n["enlace"])
    aviso(f"Notas sin link en la planilla: {sin}")

    orden = sorted(meses, key=lambda m: m[3:] + m[:2])
    if ultimo > HASTA_RELEVADO:
        sys.exit(f"La planilla llega al {ultimo:%d-%m-%Y}: actualizar HASTA_RELEVADO ({HASTA_RELEVADO:%d-%m-%Y})")
    hasta = HASTA_RELEVADO
    datos = {
        "generado": datetime.date.today().strftime("%d-%m-%Y"),
        "periodo": {"desde": DESDE.strftime("%d-%m-%Y"), "hasta": hasta.strftime("%d-%m-%Y"), "meses": orden, "abierto": ULTIMO_MES_ABIERTO},
        "siniestros": siniestros, "resguardo": {"notas": notas_resguardo},
    }
    escribir_json(SITIO_DATOS / "siniestros.json", datos, compacto=True)
    v = sum(s["verificado"] for s in siniestros)
    faltan = set(FUERA_CON_NECOCHEA) - {s["id"] for s in siniestros}
    if faltan:
        sys.exit(f"No están en la planilla: {sorted(faltan)}")
    aviso(f"Fuera de alcance, no se publican ({len(afuera)}): {', '.join(afuera)}")
    aviso(f"{len(siniestros)} siniestros ({v} verificados) y {sum(len(s['notas']) for s in siniestros)} notas, más {notas_resguardo} con resguardo -> docs/datos/siniestros.json")
    for q, a, b in cambios:
        print("---", q, "\n  antes:", a, "\n  ahora:", b)


if __name__ == "__main__":
    main()
