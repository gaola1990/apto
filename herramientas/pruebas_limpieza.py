"""Pruebas: los datos de contacto de un comprador no llegan a detalles.json (python herramientas/pruebas_limpieza.py).

Todos los correos y teléfonos de aquí son inventados. No usan internet: se simula la API de Mercado Público."""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nube  # noqa: E402

ok, malas = 0, []


def prueba(nombre, condicion):
    global ok
    if condicion:
        ok += 1
    else:
        malas.append(nombre)


# 1) Formas de correo y teléfono: ninguna parte queda en el texto compactado. "zq" marca las palabras del contacto.
CONTACTOS = {
    "simple": "zqfulana@zqmunicipio.cl",
    "con puntos y guion bajo": "zqfulana.zqmengano_zqtres@zqmunicipio.cl",
    "gobierno": "zqfulana@zqmunicipio.gob.cl",
    "varios niveles": "zqfulana@zqdepto.zqsalud.zqmunicipio.gob.cl",
    "dominio con guion": "zqfulana@zqsan-zqjose.cl",
    "nivel de una letra": "zqfulana@a.zqmunicipio.cl",
    "espacio antes de la arroba": "zqfulana @zqmunicipio.cl",
    "espacio después de la arroba": "zqfulana@ zqmunicipio.cl",
    "mayúsculas": "ZQFULANA@ZQMUNICIPIO.CL",
    "con tilde": "zqjosé@zqmunicipio.cl",
    "entre paréntesis y punto final": "(zqfulana@zqmunicipio.cl).",
    "después de dos puntos": "correo:zqfulana@zqmunicipio.cl",
    "dos juntos": "zqfulana@zqmunicipio.cl;zqmengano@zqmunicipio.cl",
    "teléfono con +56": "+56 9 8765 4321",
    "teléfono con etiqueta": "Fono: 45 2973000",
    "celular pegado a letras": "celular: 98765432zq",
}
for nombre, contacto in CONTACTOS.items():
    salida = nube.compacto(f"Compra de guantes quirurgicos. Consultas a {contacto} durante la semana. Incluye mascarillas.").split()
    prueba(f"contacto fuera: {nombre}", not any("zq" in w for w in salida))
    prueba(f"producto se conserva: {nombre}", {"guantes", "quirurgicos", "mascarillas", "incluye"} <= set(salida))

# 2) Textos sin contacto: la limpieza no cambia nada
SIN_CONTACTO = [
    "Teléfonos IP y central telefónica para oficinas",
    "Celular 128 GB con contacto metalico y fono auricular",
    "Disco de corte 115 x 1,6 mm @ 13300 rpm",
    "@ tornillos @ golillas",
    "Norma ISO 9001, resolucion 1.234.567, codigo BIP 40012345-0",
    "Sitio www.zqmunicipio.cl para descargar las bases",
    "Red social @zqmunicipio",
]
for i, texto in enumerate(SIN_CONTACTO, 1):
    prueba(f"sin contacto {i}: texto intacto", nube.limpiar(texto) == texto)

# 3) De punta a punta: main() con una API simulada escribe detalles.json sin contactos y con los demás campos bien
FICHA = {
    "Descripcion": "Guantes para el hospital. Contacto zqfulana.zqmengano@zqmunicipio.gob.cl, fono: 45 2973000",
    "Items": {"Listado": [{"NombreProducto": "Guantes quirurgicos", "Descripcion": "consultar a zqmengano@zqmunicipio.cl",
                           "CodigoCategoria": "42132203", "CodigoProducto": "42132203"}]},
    "MontoEstimado": 1500000,
    "Comprador": {"RegionUnidad": "Región de la Araucanía ", "NombreOrganismo": "Municipalidad de Prueba"},
}


def falsa(q, intentos=6):
    if q.startswith("estado="):
        return {"Listado": [{"CodigoExterno": "1-1-LE26", "Nombre": "Guantes", "FechaCierre": "2099-01-01T00:00:00"}]}
    return {"Listado": [FICHA]}


with tempfile.TemporaryDirectory() as raiz:
    nube.RAIZ, nube.get, nube.time.sleep = raiz, falsa, lambda s: None
    nube.main(1)
    crudo = open(os.path.join(raiz, "detalles.json"), encoding="utf8").read()
    item = json.loads(crudo)["items"]["1-1-LE26"]
    abiertos = open(os.path.join(raiz, "datos-abiertos", "descripciones.jsonl"), encoding="utf8").read()
prueba("detalles.json sin partes de contacto", "zq" not in crudo and "2973000" not in crudo and "@" not in crudo)
prueba("descripciones.jsonl sin partes de contacto", "zq" not in abiertos and "@" not in abiertos)
prueba("detalles.json conserva los productos", {"guantes", "quirurgicos"} <= set(item["t"].split()))
prueba("detalles.json conserva categorías", item["c"] == ["421322"])
prueba("detalles.json conserva el monto", item["m"] == 1500000)
prueba("detalles.json conserva el organismo", item["o"] == "Municipalidad de Prueba")
prueba("detalles.json conserva la región", item["r"] == nube.region("Región de la Araucanía "))
prueba("detalles.json tiene solo sus cinco campos", sorted(item) == ["c", "m", "o", "r", "t"])

print(f"Limpieza de contactos: {ok} bien, {len(malas)} mal")
for m in malas:
    print("  ✗", m)
sys.exit(1 if malas else 0)
