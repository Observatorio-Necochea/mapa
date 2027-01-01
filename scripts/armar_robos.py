"""Arma docs/datos/robos_necochea.json: denuncias de robo o hurto de vehículos inscriptas en los registros del
automotor de la ciudad de Necochea, por año (pedido del Observatorio, 19/12/2026; solo Necochea desde el 23/12/2026,
porque el Observatorio es local y no necesita los datos de todo el país).

Uso:  python3 scripts/armar_robos.py

Entrada: datos/crudos/dnrpa/robos-<año>.zip (scripts/descargar_robos.py). Los archivos son nacionales; de ahí se
cuentan solo los trámites de los registros seccionales Necochea Nº 1, 2 y 3.
No se cuentan los "COMUNICACIÓN DE RECUPERO". No se lee ni se publica ningún dato de titulares.
"""

import collections
import csv
import datetime as dt
import io
import zipfile

from comun import CRUDOS, RAIZ, SITIO_DATOS, ErrorRed, aviso, escribir_json

ZIPS = CRUDOS / "dnrpa"
SALIDA = SITIO_DATOS / "robos_necochea.json"
ANIOS = range(2018, 2027)
TIPO_DENUNCIA = "DENUNCIA DE ROBO"


def leer_denuncias():
    """Rinde (año, mes, es de Necochea) por cada denuncia, con la fecha del trámite. Ver DATOS.md, sección 42."""
    for anio in ANIOS:
        ruta = ZIPS / f"robos-{anio}.zip"
        if not ruta.exists():
            raise ErrorRed(f"Falta {ruta}; correr antes scripts/descargar_robos.py")
        with zipfile.ZipFile(ruta) as z:
            for nombre in sorted(z.namelist()):
                if not nombre.lower().endswith(".csv"):
                    continue
                with z.open(nombre) as f:
                    for r in csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig", newline="")):
                        if r["tramite_tipo"].startswith(TIPO_DENUNCIA):
                            yield int(r["tramite_fecha"][:4]), int(r["tramite_fecha"][5:7]), "NECOCHEA" in r["registro_seccional_descripcion"].upper()


def main():
    necochea, meses = collections.Counter(), set()
    for anio, mes, es_necochea in leer_denuncias():
        meses.add((anio, mes))       # el período es el del archivo, aunque un mes no tenga denuncias en Necochea
        if es_necochea:
            necochea[anio] += 1
    if not necochea:
        raise ErrorRed("Ningún trámite de los registros de Necochea: revisar los archivos")
    hoy = dt.date.today().isoformat()
    desde, hasta = min(meses), max(meses)
    salida = {
        "generado": hoy,
        "fuente": {
            "organismo": "Ministerio de Justicia de la Nación, Dirección Nacional de los Registros Nacionales de la Propiedad del Automotor y de Créditos Prendarios (DNRPA)",
            "titulo": "Robos y recuperos de autos",
            "pagina": "https://datos.gob.ar/dataset/justicia-robos-recuperos-autos",
            "licencia": "Creative Commons Atribución 4.0 (CC BY 4.0)",
            "descargado": hoy,
            "archivos": [f"robos-{a}.zip" for a in ANIOS],
        },
        "periodo": {"desde": f"{desde[0]}-{desde[1]:02d}", "hasta": f"{hasta[0]}-{hasta[1]:02d}"},
        "registros": 3,
        "total": sum(necochea.values()),
        "anios": {str(a): necochea[a] for a in sorted(necochea)},
    }
    escribir_json(SALIDA, salida)
    print(f"Necochea: {salida['total']} denuncias, {salida['anios']}")
    print(f"Escrito: {SALIDA.relative_to(RAIZ)}")


if __name__ == "__main__":
    try:
        main()
    except ErrorRed as e:
        aviso(f"Error: {e}")
        raise SystemExit(1)
