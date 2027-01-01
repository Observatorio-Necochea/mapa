"""Lector mínimo de planillas Excel (.xlsx, Office Open XML) con la biblioteca estándar.

Lee los valores guardados de cada celda: textos (cadenas compartidas, en línea o resultado de
fórmula), números y booleanos. No interpreta formatos: una fecha llega como el número de serie de
Excel; para pasarla a fecha, usar `fecha_excel`.

Uso:  from leer_xlsx import leer_xlsx, fecha_excel
      hojas = leer_xlsx("planilla.xlsx")   # {nombre de la hoja: [[valor, ...], ...]}

Referencia: ECMA-376, "Office Open XML File Formats", parte 1 (SpreadsheetML).
"""

import datetime
import posixpath
import re
import zipfile
import xml.etree.ElementTree as ET

NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}


def _columna(ref):
    letras = re.match(r"[A-Z]+", ref).group(0)
    n = 0
    for c in letras:
        n = n * 26 + (ord(c) - 64)
    return n - 1


def _texto(nodo):
    return "".join(t.text or "" for t in nodo.iter("{%s}t" % NS["m"]))


def leer_xlsx(ruta):
    hojas = {}
    with zipfile.ZipFile(ruta) as z:
        compartidas = []
        if "xl/sharedStrings.xml" in z.namelist():
            raiz = ET.fromstring(z.read("xl/sharedStrings.xml"))
            compartidas = [_texto(si) for si in raiz.findall("m:si", NS)]
        libro = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        destinos = {r.get("Id"): r.get("Target") for r in rels.findall("rel:Relationship", NS)}
        for hoja in libro.find("m:sheets", NS):
            destino = destinos[hoja.get("{%s}id" % NS["r"])]
            ruta_hoja = destino.lstrip("/") if destino.startswith("/") else posixpath.join("xl", destino)
            raiz = ET.fromstring(z.read(ruta_hoja))
            filas = []
            for fila in raiz.iter("{%s}row" % NS["m"]):
                valores = []
                for c in fila.findall("m:c", NS):
                    i = _columna(c.get("r"))
                    while len(valores) < i:
                        valores.append(None)
                    tipo = c.get("t")
                    v = c.find("m:v", NS)
                    if tipo == "inlineStr":
                        valor = _texto(c.find("m:is", NS))
                    elif v is None or v.text is None:
                        valor = None
                    elif tipo == "s":
                        valor = compartidas[int(v.text)]
                    elif tipo in ("str", "e"):
                        valor = v.text
                    elif tipo == "b":
                        valor = v.text == "1"
                    else:
                        n = float(v.text)
                        valor = int(n) if n.is_integer() else n
                    valores.append(valor)
                filas.append(valores)
            hojas[hoja.get("name")] = filas
    return hojas


def fecha_excel(valor):
    """Número de serie de Excel (sistema 1900) a fecha. Deja pasar textos y vacíos."""
    if isinstance(valor, (int, float)) and not isinstance(valor, bool):
        return datetime.date(1899, 12, 30) + datetime.timedelta(days=int(valor))
    return valor
