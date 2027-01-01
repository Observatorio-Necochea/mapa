"""Publica la lista confirmada de postas sanitarias de verano 2026-2027."""

from comun import RAIZ, SITIO_DATOS, anotar_procesamiento, leer_json, escribir_json

FUENTE = RAIZ / "datos" / "postas_sanitarias_verano.geojson"


def main():
    datos = leer_json(FUENTE)
    features = datos.get("features", [])
    if not features or any(f.get("properties", {}).get("estado") != "confirmada" for f in features):
        raise ValueError("La capa solo puede publicar postas confirmadas.")
    escribir_json(SITIO_DATOS / "postas_sanitarias_verano.geojson", datos, compacto=True)
    anotar_procesamiento("postas_sanitarias_verano", {"elementos": len(features)})
    print(f"Postas sanitarias de verano: {len(features)}.")


if __name__ == "__main__":
    main()
