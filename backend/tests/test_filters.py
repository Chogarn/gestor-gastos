"""Búsqueda y filtros de los listados de gastos e ingresos (`app/filters.py`)."""

import pytest
from helpers import cat, new_expense, new_income

RESOURCES = [("expenses", new_expense), ("incomes", new_income)]


def descriptions(client, url):
    response = client.get(url)
    assert response.status_code == 200, response.json
    return sorted(m["description"] for m in response.json)


@pytest.mark.parametrize("path,create", RESOURCES)
def test_search_in_description_ignores_case(client, path, create):
    create(client, description="Supermercado Día")
    create(client, description="Cena en el SUPER")
    create(client, description="Taxi")
    assert descriptions(client, f"/api/{path}?q=super") == ["Cena en el SUPER", "Supermercado Día"]
    # Espacios alrededor no cuentan
    assert descriptions(client, f"/api/{path}?q=%20%20taxi%20") == ["Taxi"]


def test_search_matches_category_name(client):
    new_expense(client, description="Nafta", category_id=cat(client, "Transporte"))
    new_expense(client, description="Almuerzo")  # categoría Comida
    assert descriptions(client, "/api/expenses?q=transp") == ["Nafta"]


@pytest.mark.parametrize("path,create", RESOURCES)
def test_search_wildcards_are_literal(client, path, create):
    create(client, description="Descuento 50% off")
    create(client, description="Descuento 500 pesos")
    create(client, description="archivo_final")
    create(client, description="archivoXfinal")
    assert descriptions(client, f"/api/{path}?q=50%25") == ["Descuento 50% off"]
    assert descriptions(client, f"/api/{path}?q=o_f") == ["archivo_final"]


@pytest.mark.parametrize("path,create", RESOURCES)
def test_date_range_is_inclusive(client, path, create):
    for day in ("2026-08-31", "2026-09-01", "2026-09-15", "2026-09-30", "2026-10-01"):
        create(client, date=day, description=day)
    assert descriptions(client, f"/api/{path}?date_from=2026-09-01&date_to=2026-09-30") == [
        "2026-09-01",
        "2026-09-15",
        "2026-09-30",
    ]
    # Un solo extremo
    assert descriptions(client, f"/api/{path}?date_from=2026-09-30") == ["2026-09-30", "2026-10-01"]
    assert descriptions(client, f"/api/{path}?date_to=2026-08-31") == ["2026-08-31"]


@pytest.mark.parametrize("path,create", RESOURCES)
def test_amount_range_is_inclusive(client, path, create):
    for amount in ("9.99", "10", "50.50", "100", "100.01"):
        create(client, amount=amount, description=amount)
    assert descriptions(client, f"/api/{path}?min_amount=10&max_amount=100") == ["10", "100", "50.50"]
    assert descriptions(client, f"/api/{path}?min_amount=100") == ["100", "100.01"]
    assert descriptions(client, f"/api/{path}?max_amount=9.99") == ["9.99"]


@pytest.mark.parametrize("path,create", RESOURCES)
def test_filters_combine(client, path, create):
    create(client, description="Super grande", amount="80", date="2026-09-10")
    create(client, description="Super chico", amount="5", date="2026-09-11")
    create(client, description="Super de agosto", amount="80", date="2026-08-10")
    create(client, description="Farmacia", amount="80", date="2026-09-12")
    url = f"/api/{path}?q=super&min_amount=20&month=2026-09"
    assert descriptions(client, url) == ["Super grande"]
    # Con límite, sigue ordenado de más reciente a más antiguo
    latest = client.get(f"/api/{path}?q=super&limit=2").json
    assert [m["description"] for m in latest] == ["Super chico", "Super grande"]


@pytest.mark.parametrize("path,create", RESOURCES)
def test_search_only_sees_own_movements(client, other_client, path, create):
    create(client, description="Regalo mío")
    create(other_client, description="Regalo ajeno")
    assert descriptions(client, f"/api/{path}?q=regalo") == ["Regalo mío"]


@pytest.mark.parametrize("path,create", RESOURCES)
@pytest.mark.parametrize(
    "query,field",
    [
        ("date_from=2026-13-01", "date_from"),
        ("date_to=ayer", "date_to"),
        ("date_from=2026-09-10&date_to=2026-09-01", "date_to"),
        ("min_amount=-1", "min_amount"),
        ("max_amount=abc", "max_amount"),
        ("max_amount=NaN", "max_amount"),
        ("min_amount=50&max_amount=10", "max_amount"),
        ("q=" + "x" * 101, "q"),
    ],
)
def test_filter_validation(client, path, create, query, field):
    response = client.get(f"/api/{path}?{query}")
    assert response.status_code == 400
    assert field in response.json["errors"]


@pytest.mark.parametrize("path,create", RESOURCES)
def test_validation_reports_every_error_at_once(client, path, create):
    response = client.get(f"/api/{path}?date_from=mal&min_amount=mal")
    assert response.status_code == 400
    assert {"date_from", "min_amount"} <= set(response.json["errors"])


@pytest.mark.parametrize("path,create", RESOURCES)
def test_empty_filters_are_ignored(client, path, create):
    create(client)
    url = f"/api/{path}?q=&date_from=&date_to=&min_amount=&max_amount="
    assert len(client.get(url).json) == 1
