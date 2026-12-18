"""Serie histórica oficial del Ministerio de Seguridad para el partido de Necochea (06581).

Uso:  python3 scripts/descargar_snic.py            (descarga y procesa)
      python3 scripts/descargar_snic.py --offline  (procesa lo ya guardado en datos/crudos/snic/)

Fuentes (vía datos.gob.ar, Ministerio de Seguridad de la Nación):
  - SNIC Departamental (anual, 2000-2025):
    https://datos.gob.ar/dataset/snic-departamental-estadisticas-criminales-en-la-republica-argentina-por-departamentos
  - SAT Muertes viales (2017-2025):
    https://datos.gob.ar/dataset/muertes-viales-sistema-de-alerta-temprana-estadisticas-criminales-en-la-republica-argentina

Solo conserva datos del partido de Necochea (código INDEC 06581) y nunca incluye
datos personales: únicamente totales anuales (SNIC) y hechos viales fatales
anonimizados con sus coordenadas redondeadas a 5 decimales (SAT-MV).
"""

import collections
import csv
import sys

from comun import (CRUDOS, SITIO_DATOS, ErrorRed, anotar_procesamiento, aviso,
                   coleccion, descargar, escribir_json, sha256)

URL_SNIC = "https://cloud-snic.minseg.gob.ar/Bases/SNIC/snic-departamentos-anual.csv"
URL_SAT = "https://cloud-snic.minseg.gob.ar/Bases/SAT/MV/SAT-MV-BU.csv"

CRUDO_SNIC = CRUDOS / "snic" / "snic-departamentos-anual.csv"
CRUDO_SAT = CRUDOS / "snic" / "SAT-MV-BU.csv"

DEPARTAMENTO_ID = "06581"
DECIMALES = 5


def a_num(valor, redondear=2):
    """Convierte un número decimal con coma o punto; devuelve None si está vacío."""
    s = (valor or "").strip()
    if not s:
        return None
    try:
        n = float(s.replace(",", "."))
        if redondear is None:
            return n
        return int(n) if n.is_integer() else round(n, redondear)
    except ValueError:
        return None


def procesar_snic():
    contenido = CRUDO_SNIC.read_bytes()
    texto = contenido.decode("utf-8-sig")
    delimitador = ";" if texto[:500].count(";") >= texto[:500].count(",") else ","

    por_anio = collections.defaultdict(lambda: {
        "total_hechos": 0,
        "total_victimas": 0,
        "delitos": [],
    })
    filas_neco = 0
    for fila in csv.DictReader(texto.splitlines(), delimiter=delimitador):
        dep_id = (fila.get("departamento_id") or "").strip().zfill(5)
        if dep_id != DEPARTAMENTO_ID:
            continue
        anio = (fila.get("anio") or "").strip()
        if not anio:
            continue
        filas_neco += 1
        hechos = a_num(fila.get("cantidad_hechos")) or 0
        victimas = a_num(fila.get("cantidad_victimas")) or 0
        tasa_hechos = a_num(fila.get("tasa_hechos"))
        tasa_victimas = a_num(fila.get("tasa_victimas"))
        nombre = (fila.get("codigo_delito_snic_nombre") or "").strip()
        por_anio[anio]["total_hechos"] += hechos
        por_anio[anio]["total_victimas"] += victimas
        if hechos > 0 or victimas > 0:
            registro = {
                "codigo": (fila.get("codigo_delito_snic_id") or "").strip(),
                "delito": nombre,
                "hechos": hechos,
                "victimas": victimas,
            }
            if tasa_hechos is not None:
                registro["tasa_hechos"] = tasa_hechos
            if tasa_victimas is not None:
                registro["tasa_victimas"] = tasa_victimas
            por_anio[anio]["delitos"].append(registro)

    anios_ordenados = sorted(por_anio.keys())
    serie = []
    for anio in anios_ordenados:
        d = por_anio[anio]
        d["delitos"].sort(key=lambda x: (-x["hechos"], x["delito"]))
        serie.append({
            "anio": int(anio),
            "total_hechos": d["total_hechos"],
            "total_victimas": d["total_victimas"],
            "delitos": d["delitos"],
        })

    salida = {
        "organismo": "Ministerio de Seguridad de la Nación (SNIC)",
        "url_fuente": "https://datos.gob.ar/dataset/snic-departamental-estadisticas-criminales-en-la-republica-argentina-por-departamentos",
        "url_datos": URL_SNIC,
        "partido": "Necochea",
        "departamento_id": DEPARTAMENTO_ID,
        "periodo": {"desde": int(anios_ordenados[0]), "hasta": int(anios_ordenados[-1])} if anios_ordenados else None,
        "serie": serie,
    }
    escribir_json(SITIO_DATOS / "snic_necochea.json", salida)
    return {
        "archivo_crudo": f"snic/{CRUDO_SNIC.name}",
        "sha256_crudo": sha256(contenido),
        "filas_partido": filas_neco,
        "anios": len(anios_ordenados),
        "desde": anios_ordenados[0] if anios_ordenados else None,
        "hasta": anios_ordenados[-1] if anios_ordenados else None,
    }


def procesar_sat():
    contenido = CRUDO_SAT.read_bytes()
    texto = contenido.decode("latin-1")
    delimitador = ";" if texto[:1000].count(";") >= texto[:1000].count(",") else ","

    hechos = {}
    sin_coord = 0
    for fila in csv.DictReader(texto.splitlines(), delimiter=delimitador):
        dep_id = (fila.get("departamento_id") or "").strip().zfill(5)
        if dep_id != DEPARTAMENTO_ID:
            continue
        hid = (fila.get("id_hecho") or "").strip()
        if not hid:
            continue
        if hid not in hechos:
            lat = a_num(fila.get("latitud"), redondear=None)
            lon = a_num(fila.get("longitud"), redondear=None)
            if lat is None or lon is None:
                sin_coord += 1
            hechos[hid] = {
                "id_hecho": hid,
                "anio": a_num(fila.get("anio")),
                "mes": a_num(fila.get("mes")),
                "localidad": (fila.get("localidad_nombre") or "").strip() or None,
                "tipo_lugar": (fila.get("tipo_lugar") or "").strip() or None,
                "modo": (fila.get("modo_produccion_hecho") or "").strip() or None,
                "clima": (fila.get("clima_condicion") or "").strip() or None,
                "semaforo": (fila.get("semaforo_estado") or "").strip() or None,
                "lat": lat,
                "lon": lon,
                "victimas_n": 0,
                "clases_victima": [],
            }
        tipo_persona = (fila.get("tipo_persona") or "").strip().lower()
        if "victima" in tipo_persona or "víctima" in tipo_persona:
            hechos[hid]["victimas_n"] += 1
            clase = (fila.get("victima_clase") or "").strip()
            veh = (fila.get("victima_vehiculo") or "").strip()
            etiqueta = veh or clase
            if etiqueta and etiqueta.lower() != "sin determinar":
                hechos[hid]["clases_victima"].append(etiqueta)

    features = []
    for hid in sorted(hechos.keys(), key=lambda x: (hechos[x]["anio"] or 0, hechos[x]["mes"] or 0, x)):
        h = hechos[hid]
        if h["lat"] is None or h["lon"] is None:
            continue
        props = {
            "id_hecho": h["id_hecho"],
            "anio": h["anio"],
            "mes": h["mes"],
            "localidad": h["localidad"],
            "tipo_lugar": h["tipo_lugar"],
            "modo": h["modo"],
            "clima": h["clima"],
            "semaforo": h["semaforo"],
            "victimas": h["victimas_n"] or None,
            "vehiculo_victima": ", ".join(dict.fromkeys(h["clases_victima"])) or None,
        }
        features.append({
            "type": "Feature",
            "properties": {k: v for k, v in props.items() if v is not None},
            "geometry": {
                "type": "Point",
                "coordinates": [round(h["lon"], DECIMALES), round(h["lat"], DECIMALES)],
            },
        })

    escribir_json(SITIO_DATOS / "sat_muertes_viales.geojson", coleccion(features), compacto=True)
    anios = sorted({h["anio"] for h in hechos.values() if h["anio"]})
    return {
        "archivo_crudo": f"snic/{CRUDO_SAT.name}",
        "sha256_crudo": sha256(contenido),
        "hechos_unicos": len(hechos),
        "con_coordenadas": len(features),
        "sin_coordenadas": sin_coord,
        "desde": anios[0] if anios else None,
        "hasta": anios[-1] if anios else None,
    }


def main():
    if "--offline" not in sys.argv:
        for url, destino in ((URL_SNIC, CRUDO_SNIC), (URL_SAT, CRUDO_SAT)):
            try:
                descargar(url, destino, timeout=300)
            except ErrorRed as e:
                aviso(f"{e}\nSe usa el CSV guardado en {destino}, si existe.")

    if not CRUDO_SNIC.exists() or not CRUDO_SAT.exists():
        aviso("Faltan archivos crudos de SNIC o SAT-MV en datos/crudos/snic/.")
        return 1

    info_snic = procesar_snic()
    info_sat = procesar_sat()
    anotar_procesamiento("snic_necochea", info_snic)
    anotar_procesamiento("sat_muertes_viales", info_sat)
    print(f"SNIC Necochea: {info_snic['filas_partido']} filas ({info_snic['desde']}-{info_snic['hasta']})")
    print(f"SAT Muertes viales Necochea: {info_sat['con_coordenadas']} hechos con coordenadas ({info_sat['desde']}-{info_sat['hasta']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
