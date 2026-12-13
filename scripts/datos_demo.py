"""Carga una cuenta de demostración con ~6 meses de movimientos, a través de la API.

Además de los movimientos crea presupuestos, recurrentes, cuentas con una transferencia,
una compra en cuotas y dos metas de ahorro: lo que se ve en docs/capturas/.

Sirve para probar la app o sacar capturas sin escribir datos a mano. Solo usa la
biblioteca estándar y habla con la API como lo haría el navegador, así que funciona
igual contra el stack de Docker que contra el entorno de desarrollo.

    python scripts/datos_demo.py                       # http://localhost:3000
    python scripts/datos_demo.py --url http://localhost:3100 --email otra@demo.local

Úsalo contra un stack desechable: crea una cuenta nueva y, si es la primera de la base
de datos, esa cuenta reclama los datos sin dueño (ver README, "Cuentas y datos").
"""

import argparse
import json
import random
import sys
from datetime import date
from http.client import HTTPConnection, HTTPSConnection
from urllib.parse import urlsplit

# Gastos variables: (categoría, descripciones posibles, rango de monto, veces por mes)
GASTOS = [
    ("Comida", ["Supermercado", "Verdulería", "Panadería", "Cena afuera", "Almuerzo"], (8, 85), 12),
    ("Transporte", ["Combustible", "Taxi", "Estacionamiento", "Recarga transporte"], (5, 60), 6),
    ("Hogar", ["Ferretería", "Artículos de limpieza", "Luz", "Gas", "Internet"], (15, 90), 4),
    ("Ocio", ["Cine", "Libro", "Salida con amigos", "Concierto", "Videojuego"], (10, 70), 4),
    ("Otros", ["Farmacia", "Regalo", "Peluquería", "Ropa"], (10, 80), 3),
]
INGRESOS_EXTRA = [
    ("Freelance", ["Proyecto web", "Consultoría", "Diseño de landing"], (150, 600), 1),
    ("Inversiones", ["Dividendos", "Intereses plazo fijo"], (20, 90), 1),
]
RECURRENTES = [
    {"kind": "income", "category": "Salario", "description": "Sueldo", "amount": 2400, "day_of_month": 1},
    {"kind": "expense", "category": "Hogar", "description": "Alquiler", "amount": 850, "day_of_month": 5},
    {"kind": "expense", "category": "Ocio", "description": "Streaming", "amount": 12.99, "day_of_month": 12},
    {"kind": "expense", "category": "Otros", "description": "Gimnasio", "amount": 35, "day_of_month": 3},
]
PRESUPUESTOS = {"Comida": 550, "Transporte": 180, "Ocio": 150, "Otros": 120}
MESES = 6
# Cuentas además de "Cuenta principal" (que recibe todos los movimientos): nombre, tipo, saldo inicial
CUENTAS = [("Banco Nación", "bank", 3000), ("Visa", "card", -450), ("Mercado Pago", "wallet", 120)]
# Categorías de gasto extra, con su emoji
CATEGORIAS_EXTRA = [("Salud", "\U0001F48A")]  # 💊


class Api:
    """Cliente mínimo de la API: una sola conexión reutilizada y la cookie de sesión."""

    def __init__(self, base):
        url = urlsplit(base)
        conn = HTTPSConnection if url.scheme == "https" else HTTPConnection
        self.conn = conn(url.netloc, timeout=30)
        self.prefix = url.path.rstrip("/") + "/api"
        self.cookie = None

    def __call__(self, method, path, body=None):
        headers = {"Content-Type": "application/json"}
        if self.cookie:
            headers["Cookie"] = self.cookie
        data = json.dumps(body) if body is not None else None
        self.conn.request(method, self.prefix + path, body=data, headers=headers)
        resp = self.conn.getresponse()
        raw = resp.read()
        if cookie := resp.getheader("Set-Cookie"):
            self.cookie = cookie.split(";", 1)[0]
        if resp.status >= 400:
            sys.exit(f"{method} {path} -> {resp.status}: {raw.decode(errors='replace')}")
        return json.loads(raw or "null")


def meses_atras(hoy, n):
    """Primer día del mes que está `n` meses antes que `hoy`."""
    total = hoy.year * 12 + hoy.month - 1 - n
    return date(total // 12, total % 12 + 1, 1)


def dias_del_mes(inicio, hoy):
    """Último día utilizable del mes (sin pasar de hoy)."""
    siguiente = meses_atras(inicio, -1)
    ultimo = (siguiente.toordinal() - 1) - inicio.toordinal() + 1
    if (inicio.year, inicio.month) == (hoy.year, hoy.month):
        ultimo = hoy.day
    return ultimo


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--url", default="http://localhost:3000")
    parser.add_argument("--email", default="demo@demo.local")
    parser.add_argument("--password", default="Prueba-gastos-2026")
    args = parser.parse_args()

    random.seed(2026)  # mismos datos en cada ejecución
    api = Api(args.url)
    api("POST", "/auth/register", {"email": args.email, "password": args.password})
    api("PATCH", "/profile", {"name": "Usuario Demo", "currency": "USD"})

    categorias = {}
    for c in api("GET", "/categories"):
        categorias[(c["kind"], c["name"])] = c["id"]

    hoy = date.today()
    total = 0
    for n in range(MESES - 1, -1, -1):
        inicio = meses_atras(hoy, n)
        ultimo = dias_del_mes(inicio, hoy)
        for kind, filas, ruta in (("expense", GASTOS, "/expenses"), ("income", INGRESOS_EXTRA, "/incomes")):
            for categoria, descripciones, (minimo, maximo), veces in filas:
                # El mes en curso va por la mitad: menos movimientos
                for _ in range(max(1, veces * ultimo // 31)):
                    api("POST", ruta, {
                        "amount": round(random.uniform(minimo, maximo), 2),
                        "description": random.choice(descripciones),
                        "date": inicio.replace(day=random.randint(1, ultimo)).isoformat(),
                        "category_id": categorias[(kind, categoria)],
                    })
                    total += 1
        # Los meses anteriores también tuvieron sueldo, alquiler, etc. (las plantillas
        # recurrentes de abajo solo generan desde el mes en curso)
        if n > 0:
            for r in RECURRENTES:
                api("POST", "/incomes" if r["kind"] == "income" else "/expenses", {
                    "amount": r["amount"], "description": r["description"],
                    "date": inicio.replace(day=r["day_of_month"]).isoformat(),
                    "category_id": categorias[(r["kind"], r["category"])],
                })
                total += 1

    for nombre, tope in PRESUPUESTOS.items():
        api("PUT", f"/categories/{categorias[('expense', nombre)]}", {"budget": tope})

    # Las plantillas recurrentes generan el mes en curso al crearse
    for r in RECURRENTES:
        api("POST", "/recurring", {
            "kind": r["kind"], "amount": r["amount"], "description": r["description"],
            "day_of_month": r["day_of_month"], "category_id": categorias[(r["kind"], r["category"])],
        })

    for nombre, icono in CATEGORIAS_EXTRA:
        api("POST", "/categories", {"name": nombre, "kind": "expense", "icon": icono})

    cuentas = {}
    for nombre, tipo, saldo in CUENTAS:
        cuentas[nombre] = api("POST", "/accounts", {"name": nombre, "kind": tipo, "initial_balance": saldo})["id"]
    api("POST", "/transfers", {
        "from_account_id": cuentas["Banco Nación"], "to_account_id": cuentas["Mercado Pago"],
        "amount": 200, "date": hoy.isoformat(), "description": "Carga billetera",
    })

    # Compra en cuotas del mes pasado: ya generó la 1.ª y la del mes en curso
    api("POST", "/installments", {
        "description": "Heladera", "total_amount": 1200, "installments": 6,
        "first_date": meses_atras(hoy, 1).replace(day=8).isoformat(),
        "category_id": categorias[("expense", "Hogar")], "account_id": cuentas["Visa"],
    })

    vacaciones = api("POST", "/goals", {
        "name": "Vacaciones", "target_amount": 2000, "target_date": date(hoy.year + 1, 6, 30).isoformat(),
    })
    api("POST", f"/goals/{vacaciones['id']}/contributions", {"amount": 650, "date": hoy.isoformat()})
    api("POST", "/goals", {"name": "Fondo de emergencia", "target_amount": 5000})

    print(
        f"Listo: {total} movimientos, {len(PRESUPUESTOS)} presupuestos, {len(RECURRENTES)} recurrentes, "
        f"{len(CUENTAS)} cuentas extra, 1 compra en cuotas y 2 metas."
    )
    print(f"Entra en {args.url}/login con {args.email} / {args.password}")


if __name__ == "__main__":
    main()
