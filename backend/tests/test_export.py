"""Exportar gastos e ingresos a CSV (`app/export.py`)."""

import csv
import io
from datetime import date

import pytest
from helpers import cat, new_expense, new_income

RESOURCES = [("expenses", new_expense, "gastos"), ("incomes", new_income, "ingresos")]


def export(client, url):
    """GET al export -> (respuesta, filas del CSV sin el encabezado)."""
    response = client.get(url)
    assert response.status_code == 200, response.data
    text = response.data.decode("utf-8")
    assert text.startswith("﻿")  # BOM, para que Excel lea bien tildes y eñes
    rows = list(csv.reader(io.StringIO(text[1:]), delimiter=";"))
    return response, rows


@pytest.mark.parametrize("path,create,prefix", RESOURCES)
def test_export_format(client, path, create, prefix):
    create(client, amount="42350.5", description="Café y medialunas", date="2026-09-03")
    response, rows = export(client, f"/api/{path}/export")

    assert response.mimetype == "text/csv"
    assert response.headers["Content-Disposition"] == f'attachment; filename="{prefix}-todos.csv"'
    assert response.headers["Cache-Control"] == "no-store"
    assert rows[0] == [
        "Fecha",
        "Descripción",
        "Categoría",
        "Cuenta",
        "Monto (USD)",
        "Detalle",
        "Monto original",
        "Moneda",
    ]
    category = "Comida" if path == "expenses" else "Salario"
    # Fecha dd/mm/aaaa, coma decimal sin separador de miles ni símbolo
    assert rows[1] == [
        "03/09/2026",
        "Café y medialunas",
        category,
        "Cuenta principal",
        "42350,50",
        "",
        "42350,50",
        "USD",
    ]


def test_export_uses_user_currency(client):
    client.patch("/api/profile", json={"name": "", "currency": "ARS"})
    _, rows = export(client, "/api/expenses/export")
    assert rows[0][4] == "Monto (ARS)"


@pytest.mark.parametrize("path,create,prefix", RESOURCES)
def test_export_applies_filters(client, path, create, prefix):
    create(client, description="Supermercado", date="2026-09-10", amount="80")
    create(client, description="Super chico", date="2026-09-11", amount="5")
    create(client, description="Supermercado", date="2026-08-10", amount="80")
    create(client, description="Taxi", date="2026-09-12", amount="80")

    response, rows = export(client, f"/api/{path}/export?month=2026-09&q=super&min_amount=10")
    assert [r[:2] for r in rows[1:]] == [["10/09/2026", "Supermercado"]]
    assert response.headers["Content-Disposition"] == f'attachment; filename="{prefix}-2026-09.csv"'

    response, _ = export(client, f"/api/{path}/export?date_from=2026-09-01&date_to=2026-09-30")
    assert (
        response.headers["Content-Disposition"]
        == f'attachment; filename="{prefix}-2026-09-01_a_2026-09-30.csv"'
    )
    response, _ = export(client, f"/api/{path}/export?date_from=2026-09-01")
    assert response.headers["Content-Disposition"].endswith(f'"{prefix}-2026-09-01_a_hoy.csv"')


def test_export_filters_by_category(client):
    new_expense(client, description="Nafta", category_id=cat(client, "Transporte"))
    new_expense(client, description="Almuerzo")
    _, rows = export(client, f"/api/expenses/export?category_id={cat(client, 'Transporte')}")
    assert [r[1] for r in rows[1:]] == ["Nafta"]


def test_export_is_ordered_newest_first_and_ignores_limit(client):
    for day in range(1, 8):
        new_expense(client, description=f"d{day}", date=f"2026-09-0{day}")
    _, rows = export(client, "/api/expenses/export?limit=2")
    assert [r[1] for r in rows[1:]] == [f"d{day}" for day in range(7, 0, -1)]


@pytest.mark.parametrize("path,create,prefix", RESOURCES)
def test_export_only_includes_own_rows(client, other_client, path, create, prefix):
    create(client, description="Mío")
    create(other_client, description="De Bea")
    _, rows = export(client, f"/api/{path}/export")
    assert [r[1] for r in rows[1:]] == ["Mío"]


@pytest.mark.parametrize(
    "description",
    # (tab y retorno de carro también se escapan, pero la validación ya recorta los
    # espacios del principio, así que por la API no pueden llegar primeros)
    ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)"],
)
def test_export_escapes_formulas(client, description):
    """Inyección CSV: Excel no debe ejecutar como fórmula una descripción del usuario."""
    new_expense(client, description=description)
    _, rows = export(client, "/api/expenses/export")
    assert rows[1][1] == "'" + description


def test_export_escapes_formulas_in_category_and_account_names(client):
    category = client.post("/api/categories", json={"name": "=Malicia", "kind": "expense"}).json
    account = client.post("/api/accounts", json={"name": "+Cuenta", "kind": "cash"}).json
    new_expense(client, category_id=category["id"], account_id=account["id"])
    _, rows = export(client, "/api/expenses/export")
    assert rows[1][2:4] == ["'=Malicia", "'+Cuenta"]


def test_export_detail_marks_recurring_and_installments(client):
    client.post(
        "/api/recurring",
        json={"amount": "50", "description": "Netflix", "category_id": cat(client, "Ocio"),
              "day_of_month": 1, "kind": "expense"},
    )
    client.post(
        "/api/installments",
        json={"total_amount": "1000", "installments": 3, "description": "Heladera",
              "first_date": date.today().isoformat(), "category_id": cat(client, "Hogar")},
    )
    _, rows = export(client, "/api/expenses/export")
    details = {r[1]: (r[4], r[5]) for r in rows[1:]}
    assert details["Netflix"] == ("50,00", "Recurrente")
    # El resto de los centavos va en la 1.ª cuota
    assert details["Heladera"] == ("333,34", "Cuota 1/3")


def test_export_invalid_filter_returns_400(client):
    response = client.get("/api/expenses/export?min_amount=abc&date_from=ayer")
    assert response.status_code == 400
    assert set(response.json["errors"]) == {"min_amount", "date_from"}


@pytest.mark.parametrize("path", ["expenses", "incomes"])
def test_export_requires_login(app, path):
    assert app.test_client().get(f"/api/{path}/export").status_code == 401
