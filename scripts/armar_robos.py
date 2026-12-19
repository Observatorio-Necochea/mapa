"""Arma docs/datos/robos_vehiculos.json: denuncias de robo o hurto de vehículos del Registro de la
Propiedad del Automotor (DNRPA), por mes, tipo de vehículo, marca y modelo (pedido de Sebastián, 19/12/2026).

Uso:  python3 scripts/armar_robos.py

Entrada: datos/crudos/dnrpa/robos-<año>.zip (scripts/descargar_robos.py) y los mapeos de
scripts/datos_robos/: tipos_jev.json y familias_jev.json (los produce scripts/clasificar_robos.py con Jev)
y nombres.json (nombres visibles y fusiones de modelos, revisados a mano).

Qué sale y qué no:
  - Solo los trámites "DENUNCIA DE ROBO O HURTO / RETENCION INDEBIDA". Los "COMUNICACIÓN DE RECUPERO" no se cuentan.
  - Ningún dato de titulares (tipo de persona, género, año de nacimiento, localidad, país), ni patentes
    (el archivo no las trae), ni números de trámite o de registro. Solo cuentas agregadas.
  - Un modelo con menos de 50 denuncias en todo el período, o con menos de 5 en un mes y un tipo, se
    suma a "Otros modelos" de su marca. Así ningún modelo aparece con una cifra que pueda señalar a alguien.
  - Un par marca y modelo que Jev responde con confianza menor a 0,6 queda en "Otros modelos": en pares
    con dos nombres (por ejemplo HILUX SW4) la elección cambia entre corridas.
  - Las marcas con menos de 1.000 denuncias en todo el período se agrupan en "Otras marcas", sin desglose.
  - Necochea: solo totales anuales de los registros seccionales de la ciudad (Nº 1, 2 y 3).
  - Las motocicletas no figuran en este archivo: el sitio lo dice; no se las estima.
"""

import csv
import datetime as dt
import io
import json
import collections
import zipfile

from comun import CRUDOS, RAIZ, SITIO_DATOS, ErrorRed, aviso, escribir_json

ZIPS = CRUDOS / "dnrpa"
MAPEOS = RAIZ / "scripts" / "datos_robos"
SALIDA = SITIO_DATOS / "robos_vehiculos.json"
ANIOS = range(2018, 2027)
TIPO_DENUNCIA = "DENUNCIA DE ROBO"
MARCA_MINIMA = 1000
FAMILIA_MINIMA = 50
CELDA_MINIMA = 5
CONFIANZA_FAMILIA = 0.6
ALIAS_MARCA = {"VOLSKWAGEN": "VOLKSWAGEN", "MERCEDES-BENZ": "MERCEDES BENZ"}
OTRAS_MARCAS = "OTRAS MARCAS"
GRUPOS = [
    ("automovil", "Automóvil"),
    ("pickup", "Pick-up"),
    ("rural_todoterreno", "Rural y todo terreno"),
    ("utilitario_furgon", "Utilitario y furgón"),
    ("camion_carga", "Camión, tractor y remolque"),
    ("casa_rodante", "Casa rodante"),
    ("otros", "Otros y sin especificar"),
]


def leer_denuncias():
    """Rinde (año, mes, tipo, marca, modelo, registro seccional) por cada denuncia de robo o hurto.

    El año y el mes son los de la fecha del trámite (columna tramite_fecha). Ver DATOS.md, sección 42.
    """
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
                        if not r["tramite_tipo"].startswith(TIPO_DENUNCIA):
                            continue
                        fecha = r["tramite_fecha"][:10]
                        yield (int(fecha[:4]), int(fecha[5:7]), r["automotor_tipo_descripcion"],
                               ALIAS_MARCA.get(r["automotor_marca_descripcion"], r["automotor_marca_descripcion"]),
                               r["automotor_modelo_descripcion"], r["registro_seccional_descripcion"])


def cargar_mapeos():
    tipos = json.loads((MAPEOS / "tipos_jev.json").read_text(encoding="utf-8"))
    familias = json.loads((MAPEOS / "familias_jev.json").read_text(encoding="utf-8"))
    nombres = json.loads((MAPEOS / "nombres.json").read_text(encoding="utf-8"))
    return tipos, familias, nombres


def nombre_familia(token, nombres):
    if token in nombres["familias"]:
        return nombres["familias"][token]
    # Sin entrada propia: mayúscula inicial si es una palabra; se deja en mayúsculas si tiene cifras, guion o dos letras o menos.
    if any(c.isdigit() for c in token) or "-" in token or len(token) <= 2:
        return token
    return token.capitalize()


def main():
    tipos, familias, nombres = cargar_mapeos()
    filas_base = []   # (año, mes, grupo, marca, familia_o_None, seccional)
    sin_clasificar_tipo = set()
    anio_fuera_de_zip = 0
    total = 0
    for anio, mes, tipo, marca, modelo, seccional in leer_denuncias():
        total += 1
        t = tipos.get(tipo)
        if t is None:
            sin_clasificar_tipo.add(tipo)
            grupo = "otros"
        else:
            grupo = t["grupo"]  # la elección de Jev; el grupo casi no cambia entre corridas (ver DATOS.md, sección 42)
        if marca == OTRAS_MARCAS:
            fam = None
        else:
            f = familias.get(f"{marca}|{modelo}")
            if f is None or f["token"] in (None, "NINGUNA") or f["confianza"] < CONFIANZA_FAMILIA:
                fam = None
            else:
                fam = nombre_familia(f["token"], nombres)
        filas_base.append((anio, mes, grupo, marca, fam, seccional))
    if sin_clasificar_tipo:
        raise ErrorRed(f"{len(sin_clasificar_tipo)} descripciones de tipo sin clasificar con Jev; "
                       f"correr scripts/clasificar_robos.py tipos")

    # Marcas visibles: las de al menos MARCA_MINIMA denuncias en todo el período.
    marca_total = collections.Counter(f[3] for f in filas_base)
    visibles = {m for m, n in marca_total.items() if n >= MARCA_MINIMA}
    # Familias visibles: las de al menos FAMILIA_MINIMA denuncias en todo el período, dentro de su marca.
    fam_total = collections.Counter((f[3], f[4]) for f in filas_base if f[4] is not None and f[3] in visibles)
    def familia_visible(marca, fam):
        if marca == OTRAS_MARCAS or fam is None or fam_total[(marca, fam)] < FAMILIA_MINIMA:
            return None
        return fam

    # Celdas: mes × grupo × marca × familia; las de menos de CELDA_MINIMA pasan a "Otros modelos".
    meses = sorted({(a, m) for a, m, *_ in filas_base})
    indice_mes = {am: i for i, am in enumerate(meses)}
    celdas = collections.Counter()
    for anio, mes, grupo, marca, fam, _ in filas_base:
        marca = marca if marca in visibles else OTRAS_MARCAS
        fam = familia_visible(marca, fam)
        celdas[(indice_mes[(anio, mes)], grupo, marca, fam)] += 1
    for clave in [k for k in celdas if k[3] is not None and celdas[k] < CELDA_MINIMA]:
        celdas[(clave[0], clave[1], clave[2], None)] += celdas.pop(clave)

    # Catálogo de marcas y modelos.
    marcas_orden = [m for m, _ in marca_total.most_common() if m in visibles] + [OTRAS_MARCAS]
    marcas_id = {m: i for i, m in enumerate(marcas_orden)}
    total_modelo = collections.Counter()
    for (_, _, marca, fam), n in celdas.items():
        total_modelo[(marca, fam)] += n
    modelos = []
    modelo_id = {}
    for marca in marcas_orden:
        claves = [k for k in total_modelo if k[0] == marca]
        if marca == OTRAS_MARCAS:
            claves = [(marca, None)]
        claves.sort(key=lambda k: (k[1] is None, -total_modelo[k], k[1] or ""))
        for _, fam in claves:
            modelo_id[(marca, fam)] = len(modelos)
            if marca == OTRAS_MARCAS:
                nombre = "Sin desglose"
            else:
                nombre = "Otros modelos" if fam is None else fam
            modelos.append({"marca": marcas_id[marca], "nombre": nombre, "total": total_modelo[(marca, fam)]})

    grupo_id = {g: i for i, (g, _) in enumerate(GRUPOS)}
    filas = sorted([m, grupo_id[g], modelo_id[(marca, fam)], n] for (m, g, marca, fam), n in celdas.items())

    # Controles: nada se pierde al agregar.
    suma = sum(f[3] for f in filas)
    if suma != total:
        raise ErrorRed(f"La suma de filas ({suma}) no coincide con el total de denuncias ({total})")
    fuera = sum(1 for a, m, *_ in filas_base if a not in ANIOS)
    necochea = collections.Counter()
    nombres_necochea = collections.Counter()
    for anio, mes, _, _, _, seccional in filas_base:
        if "NECOCHEA" in seccional.upper().replace("°", "º"):
            necochea[anio] += 1
            nombres_necochea[seccional] += 1

    hoy = dt.date.today().isoformat()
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
        "periodo": {"desde": f"{meses[0][0]}-{meses[0][1]:02d}", "hasta": f"{meses[-1][0]}-{meses[-1][1]:02d}"},
        "total": total,
        "meses": [f"{a}-{m:02d}" for a, m in meses],
        "grupos": [{"id": g, "nombre": n} for g, n in GRUPOS],
        "marcas": [{"nombre": nombres["marcas"].get(m, m.title()) if m != OTRAS_MARCAS else "Otras marcas",
                    "total": marca_total[m] if m != OTRAS_MARCAS else sum(
                        n for mm, n in marca_total.items() if mm not in visibles)} for m in marcas_orden],
        "modelos": modelos,
        "filas": filas,
        "necochea": {str(a): necochea[a] for a in sorted(necochea)},
        "necochea_registros": sorted(nombres_necochea),
        "_control": {"filas_fuera_de_periodo": fuera, "denuncias_leidas": total},
    }
    escribir_json(SALIDA, salida, compacto=True)
    print(f"Total de denuncias de robo o hurto: {total:,}")
    print(f"Meses: {len(meses)} ({salida['periodo']['desde']} a {salida['periodo']['hasta']}); filas publicadas: {len(filas):,}")
    print("Marcas:", [(m['nombre'], m['total']) for m in salida['marcas']][:18])
    print("Grupos:", {g: sum(f[3] for f in filas if f[1] == i) for i, (g, _) in enumerate(GRUPOS)})
    print("Necochea (registros):", salida["necochea_registros"], "totales:", salida["necochea"])
    print(f"Escrito: {SALIDA.relative_to(RAIZ)} ({SALIDA.stat().st_size:,} bytes)")


if __name__ == "__main__":
    try:
        main()
    except ErrorRed as e:
        aviso(f"Error: {e}")
        raise SystemExit(1)
