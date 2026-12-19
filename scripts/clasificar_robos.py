"""Clasifica con Jev (TypeSafe, modelo jev-latest) los datos de robos de vehículos (DNRPA).

Uso:  JEV_TOKEN=... python3 scripts/clasificar_robos.py tipos     (tipo de vehículo -> grupo)
      JEV_TOKEN=... python3 scripts/clasificar_robos.py modelos   (marca y modelo -> nombre de familia)

La clave se toma de la variable de entorno JEV_TOKEN y nunca se escribe en el repositorio.
Salidas: scripts/datos_robos/tipos_jev.json y scripts/datos_robos/familias_jev.json. Cada entrada
guarda la respuesta de Jev y su confianza; armar_robos.py aplica los umbrales (0,6 para el grupo y
0,5 para la familia) y deja fuera lo que no llega.

Cómo se pregunta:
  - tipos: una pregunta por descripción de tipo, con siete grupos posibles. Jev ve solo el texto del registro.
  - modelos: una pregunta por par marca y modelo con al menos 5 denuncias. Las opciones son las palabras
    del propio texto registrado, más "NINGUNA"; Jev elige cuál es el nombre comercial de la familia.
Las preguntas van en paralelo (12 a la vez) y se reintentan tres veces si fallan. Si el archivo de
salida ya existe, solo se consultan las claves que faltan (para rehacer todo, borrar el archivo).
"""

import asyncio
import collections
import json
import os
import re
import sys
import time

from comun import RAIZ, ErrorRed, aviso

MAPEOS = RAIZ / "scripts" / "datos_robos"
CONCURRENCIA = 12
MODELO_JEV = "jev-latest"
MINIMO_DENUNCIAS_MODELO = 5

GRUPOS = {
    "automovil": "Autos de pasajeros: sedán, berlina, coupé, familiar, hatchback, limusina, break o station wagon, de 2 a 5 puertas o ptas.",
    "rural_todoterreno": "Rural (carrocería alta de uso mixto), todo terreno, jeep o 4x4 de uso civil.",
    "pickup": "Pick-up o camioneta de caja abierta con cabina simple, doble o media cabina. No incluye camiones ni chasis con caja.",
    "utilitario_furgon": "Furgón, furgoneta o utilitario de carga liviana con carrocería cerrada.",
    "camion_carga": "Camión, camión con grúa o volcador, chasis con cabina para camión (con caja abierta, playa o volcadora), tractor de carretera (incluido el de cabina dormitorio), semirremolque, acoplado o remolque de carga.",
    "casa_rodante": "Casa rodante o motorhome: vehículo con vivienda incorporada.",
    "otros": "Ómnibus, minibús, microómnibus, midibús, transporte de pasajeros, ambulancia, maquinaria, combi o kombi, motovehículo, o texto sin tipo identificable (fechas, códigos o \"sin especificación\").",
}


def tokens_modelo(modelo, marca):
    """Palabras del modelo registrado, sin la marca repetida y sin repetidas (hasta seis)."""
    marca_tok = set(marca.split()) | ({"VW"} if marca == "VOLKSWAGEN" else set())
    out = []
    for t in re.split(r"\s+", modelo.strip()):
        t = t.strip(".,;:/-()")
        if not t or t in marca_tok or t in out:
            continue
        out.append(t)
    return out[:6]


async def preguntar_tipo(client, descripcion):
    from typesafe_sdk import Choice
    q = Choice(
        instructions=("Clasificá el tipo de vehículo del registro de automotores en uno de los grupos. "
                      "El texto puede tener abreviaturas, errores de tipeo o puntuación. "
                      "Si el texto no permite identificar un tipo de vehículo, elegí \"otros\"."),
        criteria=GRUPOS)
    r = await client.system_one(state={"tipo_registrado": descripcion}, questions={"grupo": q})
    a = r.choices["grupo"]
    return {"grupo": a.choice, "confianza": round(a.confidence, 3)}


async def preguntar_modelo(client, marca, modelo):
    from typesafe_sdk import Choice
    toks = tokens_modelo(modelo, marca)
    if not toks:
        return {"token": None, "confianza": 1.0}
    criteria = {t: f"Palabra {i + 1} del texto registrado." for i, t in enumerate(toks)}
    criteria["NINGUNA"] = "Ninguna de las palabras es el nombre comercial del modelo (solo motor, versión o código)."
    q = Choice(
        instructions=(f"La marca registrada es {marca}. Elegí la palabra del modelo registrado que es el nombre "
                      "comercial de la familia del vehículo, tal como se vende (por ejemplo GOL, HILUX, S10, CORSA, "
                      "FIORINO). No elijas la cilindrada, el motor, la versión (LS, GL, XLS), las puertas ni la marca. "
                      "Si el nombre comercial es un número (por ejemplo 9 o 206), elegilo igual."),
        criteria=criteria)
    r = await client.system_one(state={"marca": marca, "modelo_registrado": modelo}, questions={"familia": q})
    a = r.choices["familia"]
    return {"token": a.choice, "confianza": round(a.confidence, 3)}


async def main(modo):
    from typesafe_sdk import AsyncTypeSafeClient
    from armar_robos import leer_denuncias, ALIAS_MARCA, OTRAS_MARCAS
    clave_api = os.environ.get("JEV_TOKEN")
    if not clave_api:
        raise ErrorRed("Falta la variable de entorno JEV_TOKEN")
    cnt = collections.Counter()
    if modo == "tipos":
        for _, _, tipo, _, _, _ in leer_denuncias():
            cnt[tipo] += 1
        items = [k for k, _ in cnt.most_common()]
        salida = MAPEOS / "tipos_jev.json"
        clave = lambda k: k
    else:
        for _, _, _, marca, modelo, _ in leer_denuncias():
            cnt[(marca, modelo)] += 1
        items = [k for k, v in cnt.most_common() if v >= MINIMO_DENUNCIAS_MODELO and k[0] != OTRAS_MARCAS]
        salida = MAPEOS / "familias_jev.json"
        clave = lambda k: f"{k[0]}|{k[1]}"
    res = json.loads(salida.read_text(encoding="utf-8")) if salida.exists() else {}
    pendientes = [k for k in items if clave(k) not in res]
    print(f"{modo}: {len(items)} claves, {len(pendientes)} por consultar a Jev ({MODELO_JEV})", file=sys.stderr)
    sem = asyncio.Semaphore(CONCURRENCIA)
    errores = []
    t0 = time.time()
    async with AsyncTypeSafeClient(api_key=clave_api, model=MODELO_JEV) as client:
        async def tarea(k):
            async with sem:
                for intento in range(3):
                    try:
                        if modo == "tipos":
                            res[clave(k)] = await preguntar_tipo(client, k)
                        else:
                            marca, modelo = k
                            out = await preguntar_modelo(client, ALIAS_MARCA.get(marca, marca), modelo)
                            res[clave(k)] = out
                        return
                    except Exception as e:  # se reintenta; si falla tres veces, queda constancia
                        if intento == 2:
                            errores.append((clave(k), type(e).__name__, str(e)[:160]))
                        await asyncio.sleep(2 * (intento + 1))
        await asyncio.gather(*(tarea(k) for k in pendientes))
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_text(json.dumps(res, ensure_ascii=False, indent=0, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Listo en {time.time() - t0:.0f} s: {len(res)} respuestas guardadas en {salida.name}; errores: {len(errores)}",
          file=sys.stderr)
    for e in errores[:10]:
        aviso(f"  error: {e}")
    if errores:
        raise ErrorRed(f"{len(errores)} consultas fallaron; volver a correr para completarlas")


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ("tipos", "modelos"):
        aviso("Uso: JEV_TOKEN=... python3 scripts/clasificar_robos.py tipos|modelos")
        raise SystemExit(2)
    try:
        asyncio.run(main(sys.argv[1]))
    except ErrorRed as e:
        aviso(f"Error: {e}")
        raise SystemExit(1)
