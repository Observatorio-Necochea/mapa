"""Archivo propio de las alertas y avisos del Servicio Meteorológico Nacional (SMN) que alcanzan al partido.

Uso:  python3 scripts/archivar_alertas_smn.py

Lee el canal de alertas del SMN en formato CAP 1.2 (https://ssl.smn.gob.ar/CAP/AR.php),
que declara "Licencia CC BY 4.0", baja cada alerta o aviso vigente y guarda en
docs/datos/alertas_smn.json los que alcanzan al partido de Necochea. El canal solo
muestra lo vigente y lo ya emitido para más adelante, y de cada alerta solo la última versión:
el archivo se arma hacia adelante, desde el día en que se encendió (ver "desde"), y anota en
"en_canal" cuáles de sus mensajes siguen publicados, para que el sitio muestre las alertas
vigentes, también las emitidas para más adelante, sin versiones viejas. Una GitHub Action lo corre cada hora
(.github/workflows/alertas-smn.yml).

"Alcanza al partido" quiere decir que el polígono de la alerta y el límite del partido
se tocan: algún vértice del límite (uno de cada diez, cada 100 m aproximadamente) cae
dentro del polígono, o algún vértice del polígono cae dentro del partido. Además se
anotan las localidades del IGN que quedan dentro. No se deduce el color de la alerta:
se guarda la severidad del estándar CAP y el titular tal como lo escribe el SMN.

El archivo solo cambia cuando entra una alerta nueva o cambia "en_canal": no guarda la hora
de cada consulta, para no generar un commit en cada pasada.
"""

import datetime as dt
import re
import sys
import time
import xml.etree.ElementTree as ET

from comun import (SITIO_DATOS, ErrorRed, aviso, caja_envolvente, cargar_limite, descargar, escribir_json, leer_json,
                   punto_en_geometria, vertices)

CANAL = "https://ssl.smn.gob.ar/CAP/AR.php"
ARCHIVO = SITIO_DATOS / "alertas_smn.json"
INTENTOS_CANAL = 3  # lecturas del canal antes de dar la corrida por fallida
ENLACE_HTML = re.compile(r'href="(https?://[^"\s]+/feeds/CAP/[^"\s]+\.xml)"')
# Lo que dice la página HTML del canal cuando está vacío (31 corridas fallidas entre el 08/12 y el 15/12/2026). Es el mismo
# canal vacío que en XML llega sin mensajes, y se trata igual: no prueba que no haya alertas (ver "Canal vacío" en main).
SIN_AVISOS = "Sin Avisos Meteorologicos"
NOTA_EN_CANAL = ("Identificadores de los mensajes de este archivo que el canal del SMN publicaba en su última lectura: "
                 "las alertas vigentes, también las emitidas para más adelante. El SMN deja en el canal solo la última "
                 "versión de cada alerta, así que una versión reemplazada sale de esta lista aunque su vigencia no haya "
                 "terminado.")
ESPERA_CANAL = 60  # segundos entre una lectura fallida y la siguiente
# Límite de pedidos del SMN (01/01/2027): con muchos mensajes publicados, el servidor empieza a responder 429 ("demasiados
# pedidos") o 503 y la corrida terminaba bien sin haber leído el resto (125 corridas entre el 23/12 y el 30/12/2026; el
# 25/12, ocho alertas del partido entraron unos 10 minutos tarde). Ante esas respuestas se espera y se vuelve a pedir el mismo
# mensaje. La tarea de GitHub se corta a los 20 minutos sin guardar nada, y hubo una corrida de 19,8: por eso se leen
# primero los mensajes más nuevos y, pasado el tope de lectura, se guarda lo leído y el resto queda para la siguiente.
CODIGOS_LIMITE = (429, 503)
ESPERA_LIMITE = 60  # segundos
ESPERAS_LIMITE = 5  # por corrida
TOPE_LECTURA = 16 * 60  # segundos desde que empieza la corrida
# Canal quieto (pedido del Observatorio, 15/12/2026): el 12/12/2026 el canal siguió publicando los mensajes del 11/12 a la
# mañana cuando el SMN ya había emitido otros (ver DATOS.md). El SMN renueva sus alertas todos los días a las 6 y a las
# 18, y fuera de hora si hace falta (Chequeado, 07/03/2025, con información del SMN); en el archivo hay emisiones de la
# tarde de hasta las 21:46 (04/12/2026). Entre una ronda temprana (6:00) y una tardía (21:46) pasan casi 16 horas: si el
# mensaje más nuevo del canal, para todo el país, tiene más que eso, el canal se da por quieto.
# Que cada ronda deje al menos un mensaje nuevo en el canal se infiere, no está comprobado: por eso el sitio dice que
# el canal "puede estar atrasado" y no que lo esté.
CANAL_QUIETO = dt.timedelta(hours=16)
NS = {"cap": "urn:oasis:names:tc:emergency:cap:1.2"}
SEVERIDAD = {"Minor": "Menor", "Moderate": "Moderada", "Severe": "Severa", "Extreme": "Extrema", "Unknown": "Desconocida"}
CERTEZA = {"Observed": "Observado", "Likely": "Probable", "Possible": "Posible", "Unlikely": "Poco probable",
           "Unknown": "Desconocida"}
URGENCIA = {"Immediate": "Inmediata", "Expected": "Esperada", "Future": "Futura", "Past": "Pasada", "Unknown": "Desconocida"}
MENSAJE = {"Alert": "Emisión", "Update": "Actualización", "Cancel": "Cancelación"}


def texto(nodo, etiqueta):
    e = nodo.find("cap:" + etiqueta, NS)
    return (e.text or "").strip() if e is not None and e.text else None


def poligono(cadena):
    """Polígono CAP ("lat,lon lat,lon ...") a GeoJSON en [lon, lat]."""
    anillo = []
    for par in cadena.split():
        lat, lon = par.split(",")
        anillo.append([float(lon), float(lat)])
    return {"type": "Polygon", "coordinates": [anillo]}


def alcance(geom, limite, caja, muestra, localidades):
    c = caja_envolvente(geom)
    if c[2] < caja[0] or c[0] > caja[2] or c[3] < caja[1] or c[1] > caja[3]:
        return None
    dentro = sum(punto_en_geometria(x, y, geom) for x, y in muestra)
    if not dentro and not any(punto_en_geometria(x, y, limite, caja) for x, y, *_ in vertices(geom)):
        return None
    return {
        "alcance": "todo el partido" if dentro == len(muestra) else "parte del partido",
        "localidades": [nombre for nombre, (x, y) in localidades if punto_en_geometria(x, y, geom)],
    }


def hora_de_emision(sent):
    """Hora de emisión ("sent") del mensaje CAP, corregida si viene adelantada.

    Desde el 11/12/2026 el SMN publica la hora de emisión con la hora de Greenwich marcada como de la Argentina: la
    alerta del domingo 13 que su mapa muestra emitida a las 11:37 llegó al canal con "sent" 14:35:43-03:00, cuando
    eran las 13:43 (comprobado con la hora del propio canal, lastBuildDate). Si la hora viene más de diez minutos en
    el futuro, se lee como hora de Greenwich y se pasa a la de la Argentina; la original queda en "enviado_canal".
    Devuelve (enviado, enviado_canal o None).
    """
    if not sent:
        return sent, None
    try:
        t = dt.datetime.fromisoformat(sent)
    except ValueError:
        return sent, None
    ahora = dt.datetime.now(dt.timezone.utc)
    if t.tzinfo is None or t - ahora <= dt.timedelta(minutes=10):
        return sent, None
    corregida = t.replace(tzinfo=dt.timezone.utc).astimezone(dt.timezone(dt.timedelta(hours=-3)))
    return corregida.isoformat(), sent


def mensaje_mas_nuevo(envios, alertas):
    """Hora de emisión del mensaje más nuevo del canal (datetime con zona), o None.

    hora_de_emision() solo corrige un mensaje que llega en el futuro, es decir, uno de menos de tres horas: un mensaje
    viejo con la hora de Greenwich marcada como de la Argentina parece tres horas más nuevo de lo que es. Si el último
    mensaje del canal que se archivó vino con la hora corrida ("enviado_canal"), se da por hecho que el SMN la sigue
    corriendo y se leen igual los mensajes viejos; si el SMN la arregla, el próximo mensaje archivado vendrá sin
    "enviado_canal" y se dejan de leer así.
    """
    del_canal = [a for a in alertas if not a.get("carga_manual") and a.get("enviado")]
    greenwich = bool(del_canal) and "enviado_canal" in max(del_canal, key=lambda a: a["enviado"])
    mas_nuevo = None
    for sent in envios:
        corregida, original = hora_de_emision(sent)
        try:
            t = dt.datetime.fromisoformat(a_hora_argentina(sent) if greenwich and not original else corregida)
        except ValueError:
            continue
        if t.tzinfo and (mas_nuevo is None or t > mas_nuevo):
            mas_nuevo = t
    return mas_nuevo


def a_hora_argentina(valor):
    """Una hora del canal leída como de Greenwich (aunque diga -03:00), pasada a la de la Argentina."""
    t = dt.datetime.fromisoformat(valor)
    return t.replace(tzinfo=dt.timezone.utc).astimezone(dt.timezone(dt.timedelta(hours=-3))).isoformat()


# El aviso nombra al partido (pedido del Observatorio, 11/12/2026: "si dice Necochea debe estar"). Los avisos a corto plazo
# listan los partidos en "areaDesc" ("BUENOS AIRES: ... - Necochea - ..."): si el partido figura, el aviso se archiva
# aunque su polígono no toque el límite.
NOMBRE_PARTIDO = re.compile(r"\bnecochea\b", re.IGNORECASE)


def enlaces_del_canal(contenido):
    """Enlaces a los mensajes CAP del canal.

    El SMN responde el canal a veces en XML (RSS) y a veces con una página HTML para personas que trae los mismos
    enlaces (comprobado el 30/11/2026: 5 de 18 pedidos vinieron en XML, pidiera lo que pidiera el encabezado Accept;
    era la causa del error "mismatched tag: line 73"). Se leen de cualquiera de las dos. Si la respuesta no es el
    canal (otra página, un error del servidor), se avisa con ValueError para reintentar: un canal vacío por error
    haría desaparecer del sitio las alertas en curso.
    """
    try:
        canal = ET.fromstring(contenido)
    except ET.ParseError:
        canal = None
    if canal is not None and canal.find("channel") is not None:
        return sorted({(i.findtext("link") or "").strip() for i in canal.iter("item")} - {""})
    texto_html = contenido.decode("utf-8", "replace")
    if "RSS CAP" not in texto_html:
        raise ValueError("la respuesta no es el canal del SMN ni en XML ni en HTML")
    enlaces = sorted(set(ENLACE_HTML.findall(texto_html)))
    if not enlaces and SIN_AVISOS in texto_html:
        return []
    if not enlaces and 'class="item"' in texto_html:
        raise ValueError("la página del canal tiene avisos pero ningún enlace a un mensaje CAP")
    return enlaces


class SinTiempo(ErrorRed):
    """La corrida llegó a TOPE_LECTURA: el mensaje queda para la próxima."""


def leer_mensaje(url, esperas, limite):
    """Baja y lee un mensaje CAP. Si el servidor frena los pedidos, espera y repite mientras queden esperas y tiempo.

    "esperas" es una lista de un elemento con las que quedan en la corrida: la comparten todos los mensajes. "limite" es
    la hora (time.monotonic) a partir de la cual no se lee más.
    """
    while True:
        if time.monotonic() >= limite:
            raise SinTiempo("sin leer, la corrida llegó a su tope de tiempo")
        try:
            return ET.fromstring(descargar(url, timeout=60, reintentos=2))
        except ErrorRed as e:
            if e.codigo not in CODIGOS_LIMITE or esperas[0] <= 0 or time.monotonic() + ESPERA_LIMITE >= limite:
                raise
            esperas[0] -= 1
            aviso(f"El SMN frena los pedidos ({e.codigo}): espero {ESPERA_LIMITE} s y sigo "
                  f"(esperas que quedan: {esperas[0]})")
            time.sleep(ESPERA_LIMITE)


def main():
    tope = time.monotonic() + TOPE_LECTURA
    limite, caja = cargar_limite()
    muestra = [(x, y) for i, (x, y, *_) in enumerate(vertices(limite)) if i % 10 == 0]
    locs = leer_json(SITIO_DATOS / "localidades.geojson", {"features": []})
    localidades = [(f["properties"].get("fna"), f["geometry"]["coordinates"][0] if f["geometry"]["type"] == "MultiPoint"
                    else f["geometry"]["coordinates"]) for f in locs["features"]]
    archivo = leer_json(ARCHIVO) or {
        "fuente": "Servicio Meteorológico Nacional (SMN), canal de alertas en formato CAP 1.2: " + CANAL,
        "licencia": "CC BY 4.0, declarada en el canal (\"Derechos de autor, Servicio Meteorologico Nacional (SMN). "
                    "Licencia CC BY 4.0.\")",
        "desde": dt.date.today().isoformat(),
        "criterio": "Alertas y avisos cuyo polígono toca el límite del partido. El archivo empieza en la fecha "
                    "\"desde\": el canal del SMN no tiene historia.",
        "alertas": [],
    }
    conocidas = {a["id"] for a in archivo["alertas"]}

    # Si la respuesta no es el canal (ver enlaces_del_canal), se reintenta antes de dar la corrida por fallida.
    for intento in range(1, INTENTOS_CANAL + 1):
        try:
            enlaces = enlaces_del_canal(descargar(CANAL, timeout=60, reintentos=2))
            break
        except (ErrorRed, ValueError) as e:
            if intento == INTENTOS_CANAL:
                aviso(f"No se pudo leer el canal del SMN en {INTENTOS_CANAL} intentos: {e}")
                return 1
            aviso(f"No se pudo leer el canal del SMN (intento {intento} de {INTENTOS_CANAL}): {e}; "
                  f"reintento en {ESPERA_CANAL} s")
            time.sleep(ESPERA_CANAL)
    # Mensajes del archivo que el canal sigue publicando ("en_canal"): de ahí salen las alertas vigentes del sitio. Si un mensaje conocido no se puede leer esta vez, cuenta igual: su enlace sigue en el canal.
    por_url = {a["url"]: a["id"] for a in archivo["alertas"]}
    en_canal = set()
    envios = []  # hora de emisión ("sent") de cada mensaje del canal, para todo el país
    # Primero los avisos a corto plazo y después los mensajes más nuevos (el nombre del archivo lleva la fecha y la hora).
    enlaces.sort(key=lambda u: ("/avisocortoplazo/" in u, u), reverse=True)
    nuevas, errores, frenados = 0, 0, 0
    esperas = [ESPERAS_LIMITE]
    for url in enlaces:
        if time.monotonic() < tope:
            time.sleep(0.5)
        try:
            alerta = leer_mensaje(url, esperas, tope)
        except (ErrorRed, ET.ParseError) as e:
            aviso(f"{url}: {e}")
            errores += 1
            frenados += isinstance(e, SinTiempo) or getattr(e, "codigo", None) in CODIGOS_LIMITE
            if url in por_url:
                en_canal.add(por_url[url])
            continue
        if texto(alerta, "sent"):
            envios.append(texto(alerta, "sent"))
        identificador = texto(alerta, "identifier")
        if not identificador:
            continue
        if identificador in conocidas:
            en_canal.add(identificador)
            continue
        for info in alerta.findall("cap:info", NS):
            zonas = []
            for area in info.findall("cap:area", NS):
                for p in area.findall("cap:polygon", NS):
                    if p.text and p.text.strip():
                        r = alcance(poligono(p.text), limite, caja, muestra, localidades)
                        if r:
                            zonas.append(dict(r, zona=texto(area, "areaDesc")))
                if NOMBRE_PARTIDO.search(texto(area, "areaDesc") or ""):
                    zonas.append({"alcance": "todo el partido", "localidades": [], "zona": texto(area, "areaDesc")})
            if not zonas:
                continue
            es_aviso = "/avisocortoplazo/" in url
            severidad = texto(info, "severity")
            enviado, enviado_canal = hora_de_emision(texto(alerta, "sent"))
            archivo["alertas"].append({
                "id": identificador,
                "tipo": "aviso a corto plazo" if es_aviso else "alerta",
                "mensaje": MENSAJE.get(texto(alerta, "msgType"), texto(alerta, "msgType")),
                "enviado": enviado,
                **({"enviado_canal": enviado_canal} if enviado_canal else {}),
                "evento": texto(info, "event"),
                "titular": texto(info, "headline"),
                "descripcion": texto(info, "description"),
                "severidad": SEVERIDAD.get(severidad, severidad),
                "certeza": CERTEZA.get(texto(info, "certainty"), texto(info, "certainty")),
                "urgencia": URGENCIA.get(texto(info, "urgency"), texto(info, "urgency")),
                # En un aviso a corto plazo el fin es la emisión más su validez: si la emisión venía adelantada, el fin
                # también, y se corrige igual. En las alertas, inicio y fin siguen los cortes de siempre y no se tocan.
                "inicio": texto(info, "onset") or enviado,
                "fin": a_hora_argentina(texto(info, "expires")) if (enviado_canal and es_aviso and texto(info, "expires")) else texto(info, "expires"),
                "alcance": "todo el partido" if any(z["alcance"] == "todo el partido" for z in zonas) else "parte del partido",
                "localidades": sorted({n for z in zonas for n in z["localidades"]}),
                "referencias": texto(alerta, "references"),
                "url": url,
            })
            conocidas.add(identificador)
            en_canal.add(identificador)
            nuevas += 1
            break
    # Un aviso del SMN que no llegó al canal y se cargó a mano ("carga_manual", con su fuente) sigue en "en_canal"
    # hasta que vence, para que el sitio lo muestre como vigente (pedido del Observatorio, 06/12/2026).
    ahora = dt.datetime.now(dt.timezone.utc)
    for a in archivo["alertas"]:
        if a.get("carga_manual") and a.get("fin") and dt.datetime.fromisoformat(a["fin"]) > ahora:
            en_canal.add(a["id"])
    # Canal vacío (pedido del Observatorio, 11/12/2026): el canal del SMN a veces entrega cero mensajes entre dos lecturas
    # buenas. Un canal vacío no prueba que las alertas se hayan levantado, así que no se borra lo ya publicado: los
    # mensajes que estaban en el canal en la última lectura y todavía no vencieron siguen en "en_canal" hasta su fin.
    if not enlaces:
        previos = set(archivo.get("en_canal") or [])
        for a in archivo["alertas"]:
            if a["id"] in previos and a.get("fin") and dt.datetime.fromisoformat(a["fin"]) > ahora:
                en_canal.add(a["id"])
    archivo["alertas"].sort(key=lambda a: a.get("enviado") or "")
    cambio_canal = archivo.get("en_canal") != sorted(en_canal)
    archivo["en_canal"] = sorted(en_canal)
    archivo["en_canal_nota"] = NOTA_EN_CANAL
    # Canal sin mensajes legibles (pedido del Observatorio, 08/12/2026): si el canal no entrega ningún mensaje para el
    # país, el sitio no puede decir "sin alertas", porque el SMN muestra alertas en su página que no llegan al canal.
    # Se anota desde cuándo pasa (solo al cambiar de estado, para no generar un commit por corrida).
    estado_previo = archivo.get("canal_sin_mensajes")
    if enlaces:
        archivo.pop("canal_sin_mensajes", None)
    elif not estado_previo:
        archivo["canal_sin_mensajes"] = {
            "desde": dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).replace(microsecond=0).isoformat(),
            "nota": "El canal del SMN no entregó ningún mensaje para el país en las lecturas desde esta hora. No quiere "
                    "decir que no haya alertas: el SMN puede estar mostrándolas en su página sin publicarlas en el canal.",
        }
    cambio_estado = archivo.get("canal_sin_mensajes") != estado_previo
    # Canal quieto (ver CANAL_QUIETO): entrega mensajes, pero el más nuevo es viejo. Se anota la hora de ese mensaje, que
    # no cambia mientras el canal siga quieto, así que no genera un commit por corrida. Si el canal está vacío, vale
    # "canal_sin_mensajes"; si no se pudo leer ningún mensaje, no se sabe y queda como estaba.
    quieto_previo = archivo.get("canal_quieto")
    ultimo_mensaje = mensaje_mas_nuevo(envios, archivo["alertas"])
    if not enlaces:
        archivo.pop("canal_quieto", None)
    elif ultimo_mensaje:
        if ahora - ultimo_mensaje > CANAL_QUIETO:
            hora = ultimo_mensaje.astimezone(dt.timezone(dt.timedelta(hours=-3))).replace(microsecond=0).isoformat()
            archivo["canal_quieto"] = {
                "ultimo_mensaje": hora,
                "nota": "El canal del SMN entrega mensajes, pero el más nuevo para todo el país se emitió a esta hora. El "
                        "SMN renueva sus alertas a las 6 y a las 18: el canal puede estar atrasado respecto de su página.",
            }
        else:
            archivo.pop("canal_quieto", None)
    cambio_estado = cambio_estado or archivo.get("canal_quieto") != quieto_previo
    if nuevas or cambio_canal or cambio_estado or not ARCHIVO.exists():
        escribir_json(ARCHIVO, archivo)
    print(f"Canal del SMN: {len(enlaces)} alertas y avisos publicados; {nuevas} nuevas para el partido; "
          f"{len(en_canal)} del partido siguen en el canal; {len(archivo['alertas'])} en el archivo desde {archivo['desde']}."
          + (f" {errores} no se pudieron leer." if errores else "")
          + (f" Mensaje más nuevo del canal: {ultimo_mensaje.isoformat()}." if ultimo_mensaje else "")
          + (" Canal quieto." if archivo.get("canal_quieto") else ""))
    if frenados:
        print(f"::warning::{frenados} mensajes del SMN quedaron sin leer (límite de pedidos o de tiempo). Los lee la próxima "
              "corrida.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
