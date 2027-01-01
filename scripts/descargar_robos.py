"""Descarga los archivos anuales de "Robos y recuperos de autos" del Registro de la Propiedad del Automotor (DNRPA).

Uso:  python3 scripts/descargar_robos.py             (descarga los nueve archivos anuales)
      python3 scripts/descargar_robos.py --offline   (verifica lo que ya está en datos/crudos/dnrpa/)

Fuente: datos.gob.ar, dataset "Robos y recuperos de autos" (Ministerio de Justicia de la Nación,
Dirección Nacional de los Registros Nacionales de la Propiedad del Automotor), licencia CC BY 4.0.
Un archivo por año: 2018 a 2025 con los doce meses; 2026 con enero a noviembre. Cada mes es un CSV
dentro del ZIP. Los archivos crudos no van al repositorio (datos/crudos/ está en .gitignore).

Qué valida: que cada ZIP abra, que tenga doce CSV (once en 2026) y que el esquema tenga las columnas
que usa armar_robos.py. Cada descarga queda anotada en datos/registro_descargas.json (URL, fecha,
tamaño y huella SHA-256).
"""

import csv
import io
import sys
import zipfile

from comun import CRUDOS, ErrorRed, aviso, descargar, sha256

DATASET = "https://datos.jus.gob.ar/dataset/a9bdfec2-0af4-433a-b810-38c91275a251"
RECURSOS = {
    2018: "e6898e12-3236-4c11-be63-17bbfc3e594d",
    2019: "1ea38e25-d111-4829-8ba0-b82f5fde138c",
    2020: "1adf676e-d6cc-4787-a700-4289b7c07ef0",
    2021: "707d3749-fbdc-4b7c-a015-60e7c2912ecc",
    2022: "b406069b-baa7-4718-8301-8a9b360a2fb6",
    2023: "c05092d8-8915-4e2a-8392-1c7b78f1ceeb",
    2024: "21eca588-a453-4481-8438-f95b8e4b94cb",
    2025: "c5eb0b07-c6e6-49f1-8ea0-165c957f5f94",
    2026: "ef496f48-2bd7-4635-959d-73038de03329",
}
MESES_ESPERADOS = {y: (11 if y == 2026 else 12) for y in RECURSOS}
COLUMNAS_USADAS = {"tramite_tipo", "tramite_fecha", "registro_seccional_descripcion",
                   "automotor_tipo_descripcion", "automotor_marca_descripcion", "automotor_modelo_descripcion"}
CARPETA = CRUDOS / "dnrpa"


def url_de(anio, recurso):
    return f"{DATASET}/resource/{recurso}/download/dnrpa-robos-recuperos-autos-{anio}.zip"


def validar(anio, contenido):
    with zipfile.ZipFile(io.BytesIO(contenido)) as z:
        archivos = [n for n in z.namelist() if n.lower().endswith(".csv")]
        if len(archivos) != MESES_ESPERADOS[anio]:
            raise ErrorRed(f"{anio}: el ZIP trae {len(archivos)} CSV y se esperaban {MESES_ESPERADOS[anio]}")
        with z.open(archivos[0]) as f:
            cabecera = next(csv.reader([f.readline().decode("utf-8-sig")]))
        faltan = COLUMNAS_USADAS - set(cabecera)
        if faltan:
            raise ErrorRed(f"{anio}: faltan columnas {sorted(faltan)}; revisar el esquema antes de seguir")
    return len(archivos)


def main():
    offline = "--offline" in sys.argv
    CARPETA.mkdir(parents=True, exist_ok=True)
    total = 0
    for anio, recurso in RECURSOS.items():
        destino = CARPETA / f"robos-{anio}.zip"
        if offline:
            if not destino.exists():
                raise ErrorRed(f"No está guardado {destino}; correr sin --offline")
            contenido = destino.read_bytes()
        else:
            contenido = descargar(url_de(anio, recurso), destino)
        meses = validar(anio, contenido)
        total += len(contenido)
        print(f"{anio}: {meses} meses, {len(contenido):,} bytes, sha256 {sha256(contenido)[:16]}…")
    print(f"Listo: {len(RECURSOS)} archivos, {total:,} bytes en {CARPETA.relative_to(CRUDOS.parent.parent)}")


if __name__ == "__main__":
    try:
        main()
    except ErrorRed as e:
        aviso(f"Error: {e}")
        sys.exit(1)
