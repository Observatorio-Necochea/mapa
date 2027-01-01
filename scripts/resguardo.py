"""Resguardo de identidad en la sección "Datos públicos sobre la seguridad" (decisión del Observatorio, 23/12/2026).

Cuando la víctima de un delito contra la integridad sexual es menor de edad, sacar los nombres no alcanza:
el parentesco, la edad, el oficio, el paraje o el enlace a la nota pueden identificarla de forma indirecta
(Ley 26.061, art. 22, https://www.argentina.gob.ar/normativa/nacional/ley-26061-110778/actualizacion).
Esas causas y esos hechos siguen contando en las estadísticas, pero se publican sin relato, título, medio,
enlace, localidad, fiscalía ni día.

Lo usa armar_seguridad.py al final, después de calcular la marca de mayor pena. También se puede correr
solo, sobre el archivo ya publicado (no hace falta la planilla):  python3 scripts/resguardo.py
Al sumar una causa: agregar su código acá, con el último estado procesal escrito sin datos que identifiquen.

La misma regla vale para la página de seguridad vial: armar_siniestros.py pasa sus registros por
resguardar_siniestros(), con los códigos de SINIESTROS.
"""

import collections
import json
import re

CASO = "Delito contra la integridad sexual, víctima menor de edad"

# Registros que se resguardan sin afirmar que la víctima sea menor de edad: porque la fuente no lo aclara o por
# respeto a las personas involucradas (decisión del Observatorio, 23/12/2026).
CASO_RESERVADO = "Delito contra la integridad sexual, identidad resguardada"
RESERVADOS = {"CASO-2026-0006", "CASO-2026-0160", "NEC-2026-0652"}

# Código de la causa -> (último estado procesal informado, cantidad de notas con las que se escribió).
CAUSAS = {
    "CASO-2026-0006": ("Una persona detenida; sin sentencia informada", 3),
    "CASO-2026-0016": ("Elevada a juicio oral; sin sentencia informada", 1),
    "CASO-2026-0058": ("Condena en juicio abreviado: 6 años de prisión", 1),
    "CASO-2026-0062": ("Condena en juicio abreviado: 15 años de prisión", 4),
    "CASO-2026-0064": ("Condena en juicio oral: 8 años de prisión", 5),
    "CASO-2026-0073": ("Condena en juicio por jurados: 10 años de prisión", 11),
    "CASO-2026-0089": ("Condena en juicio oral: 4 años de prisión", 5),
    "CASO-2026-0108": ("Condena en juicio abreviado: 14 años de prisión", 1),
    "CASO-2026-0142": ("Una persona detenida e imputada; sin sentencia informada", 4),
    "CASO-2026-0147": ("Condena en juicio oral, no firme: 12 años de prisión", 5),
    "CASO-2026-0148": ("Juicio oral en etapa de alegatos; sin sentencia informada", 3),
    "CASO-2026-0149": ("Condena en juicio por jurados: 10 años de prisión", 6),
    "CASO-2026-0153": ("Una persona detenida; sin sentencia informada", 5),
    "CASO-2026-0158": ("Condena: 10 años y 8 meses de prisión", 1),
    "CASO-2026-0160": ("Una persona detenida; sin sentencia informada", 1),
    "CASO-2026-0175": ("Condena en juicio abreviado: 14 años de prisión", 2),
    "CASO-2026-0184": ("Una persona detenida; sin sentencia informada", 6),
    "CASO-2026-0202": ("Juicio por jurados fijado; sin sentencia informada", 1),
}
HECHOS = {"NEC-2026-0175", "NEC-2026-0466", "NEC-2026-0652", "NEC-2026-0772", "NEC-2026-0773", "NEC-2026-0994"}

# Notas sueltas que dan a conocer la identidad de una persona fallecida o la edad de una persona menor: el hecho y
# sus demás notas se publican.
NOTAS_FUERA = {
    ("NEC-2026-0295", "Se conoció la identidad del joven que murió de un tiro en la cabeza en Quequén"),
    ("NEC-2026-0732", "Diario Necochea 27-03-2026"),
}

# Textos propios que reemplazan al de la planilla en hechos que no se resguardan enteros.
DESCRIPCIONES = {
    "NEC-2026-0651": "Un vecino de Quequén fue insultado, apedreado y amenazado de muerte por varios sujetos; hubo además un disparo contra una vivienda y un presunto enfrentamiento armado.",
    "NEC-2026-0732": "Una moto con dos ocupantes que circulaba en contramano evadió un control, fue perseguida y chocó contra un auto en el centro; el acompañante, menor de edad, sufrió lesiones leves.",
}

# Lo que se conserva de un hecho: solo lo que alimenta los totales y los gráficos.
CAMPOS_HECHO = ("id", "verificado", "criterio", "mes", "partido", "categoria", "bien", "modalidad", "grado",
                "arma", "genero", "aprehendidos", "robo_prensa", "mayor_pena")

# Siniestros viales con resguardo (regla del resguardo, CLAUDE.md; aprobado por el Observatorio, 23/12/2026).
SINIESTROS = {"SV-2026-S1-100"}

# Notas sueltas que no se enlazan por la misma regla: (código, medio) o (código, "medio fecha"). El siniestro y sus demás notas se publican.
NOTAS_SINIESTROS_FUERA = {
    ("SV-2026-S1-092", "Ahora!"),
    ("SV-2026-S1-084", "Diario Necochea 27-03-2026"),
}

# Lo que se conserva de un siniestro: solo lo que alimenta los totales, los filtros y los gráficos.
CAMPOS_SINIESTRO = ("id", "verificado", "criterio", "mes", "partido", "tipo", "vehiculos", "penal", "penal_a_confirmar",
                    "heridos", "graves", "fallecidos", "fuga", "alcohol", "intervencion", "delitos")

SEXUAL = re.compile(r"sexual|grooming|corrupción de menores", re.I)
MENOR = re.compile(r"\b(?:[1-9]|1[0-7]) años|\bmenor(?:es)?\b|adolescente|\bniñ|\bhij[ao]|hijastr|\bniet|sobrin|alumn|guardador", re.I)


def resguardar(hechos, novedades, previo=None):
    """Devuelve (hechos, novedades, resumen, avisos). "previo" es el resumen ya publicado: permite volver
    a correrlo sobre un archivo resguardado sin perder la cuenta de medios."""
    medios = collections.Counter((previo or {}).get("medios", {}))
    notas_hechos = (previo or {}).get("notas_hechos", 0)
    avisos, vistas = [], collections.Counter()

    # Una nota que cuenta un hecho resguardado tampoco se enlaza desde otros hechos.
    vedadas = {f["enlace"] for h in hechos if h["id"] in HECHOS for f in h["fuentes"] if f["enlace"]}

    hs = []
    for h in hechos:
        if h["id"] in HECHOS:
            if not h.get("resguardo"):
                notas_hechos += len(h["fuentes"])
                medios.update(f["medio"] for f in h["fuentes"])
            h = {**{k: h.get(k) for k in CAMPOS_HECHO}, "resguardo": "reserva" if h["id"] in RESERVADOS else "menor", "fecha": h["mes"], "exacta": False, "fuentes": []}
        elif SEXUAL.search(f"{h['categoria']} {h['calificacion']}") and MENOR.search(
                " ".join([h["descripcion"] or ""] + [f["titulo"] or "" for f in h["fuentes"]])):
            avisos.append(f"{h['id']}: posible víctima menor, revisar si va en HECHOS")
        if not h.get("resguardo"):
            fuera = [f for f in h["fuentes"] if f["enlace"] in vedadas or {(h["id"], f["titulo"]), (h["id"], f'{f["medio"]} {f["fecha"]}')} & NOTAS_FUERA]
            if fuera:
                notas_hechos += len(fuera)
                medios.update(f["medio"] for f in fuera)
                h = {**h, "fuentes": [f for f in h["fuentes"] if f not in fuera], "calificacion": None}
                if not h["fuentes"]:
                    avisos.append(f"{h['id']}: quedó sin notas para mostrar, revisar")
            if h["id"] in DESCRIPCIONES:
                h = {**h, "descripcion": DESCRIPCIONES[h["id"]]}
        hs.append(h)

    ns = []
    for n in novedades:
        c = n["caso_id"]
        if c in CAUSAS:
            vistas[c] += 1
            if not n.get("resguardo"):
                medios[n["medio"]] += 1
            n = {"id": n["id"], "caso_id": c, "resguardo": "reserva" if c in RESERVADOS else "menor",
                 "caso": CASO_RESERVADO if c in RESERVADOS else CASO, "partido": n["partido"],
                 "fecha": n["fecha"][-7:], "estado": CAUSAS[c][0], "mayor_pena": n["mayor_pena"]}
        else:
            t = f"{n['caso']} {n['titulo']} {n['informa']}"
            if SEXUAL.search(t) and MENOR.search(t):
                avisos.append(f"{n['id']} ({c}): posible víctima menor, revisar si va en CAUSAS")
        ns.append(n)

    for c, (_, esperadas) in CAUSAS.items():
        if vistas[c] != esperadas:
            avisos.append(f"{c}: tiene {vistas[c]} notas y el estado se escribió con {esperadas}; actualizarlo en CAUSAS")
    resumen = {"notas_hechos": notas_hechos, "medios": dict(medios.most_common())}
    return hs, ns, resumen, avisos


def resguardar_siniestros(siniestros):
    """Devuelve (siniestros, cantidad de notas que no se publican, avisos). Los de la lista SINIESTROS siguen
    contando en su mes, pero sin relato, notas, localidad ni día; de los de NOTAS_SINIESTROS_FUERA solo se
    saca esa nota. No se informa de qué medios son las notas:
    con tan pocos registros, la cuenta por medio diría cuáles son."""
    ss, notas, avisos = [], 0, []
    for s in siniestros:
        fuera = [n for n in s["notas"] if {(s["id"], n["medio"]), (s["id"], f'{n["medio"]} {n["fecha"]}')} & NOTAS_SINIESTROS_FUERA]
        if s["id"] in SINIESTROS:
            notas += len(s["notas"])
            s = {**{k: s[k] for k in CAMPOS_SINIESTRO}, "resguardo": "reserva", "fecha": s["mes"], "exacta": False, "notas": []}
        elif fuera:
            notas += len(fuera)
            s = {**s, "notas": [n for n in s["notas"] if n not in fuera]}
            if len(fuera) > 1 or not s["notas"]:
                avisos.append(f"{s['id']}: salieron {len(fuera)} notas y quedan {len(s['notas'])}, revisar NOTAS_SINIESTROS_FUERA")
        ss.append(s)
    en_planilla = {s["id"] for s in siniestros} | {(s["id"], k) for s in siniestros for n in s["notas"] for k in (n["medio"], f'{n["medio"]} {n["fecha"]}')}
    avisos += [f"{c}: está en resguardo.py y no en la planilla, revisar" for c in (*SINIESTROS, *NOTAS_SINIESTROS_FUERA) if c not in en_planilla]
    return ss, notas, avisos


def main():
    from comun import SITIO_DATOS, aviso, escribir_json
    ruta = SITIO_DATOS / "seguridad.json"
    d = json.loads(ruta.read_text(encoding="utf-8"))
    d["hechos"], d["novedades"], d["resguardo"], avisos = resguardar(d["hechos"], d["novedades"], d.get("resguardo"))
    escribir_json(ruta, d, compacto=True)
    for a in avisos:
        aviso(a)


if __name__ == "__main__":
    main()
