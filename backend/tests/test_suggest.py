"""Sugerencia de categoría según la descripción (`app/suggest.py`)."""

import pytest
from helpers import cat, new_expense, new_income


def suggest(client, description, path="expenses"):
    response = client.get(f"/api/{path}/suggest-category", query_string={"description": description})
    assert response.status_code == 200, response.json
    return response.json["category_id"]


def test_exact_description_ignores_case_accents_and_spaces(client):
    new_expense(client, description="Café  de la esquina", category_id=cat(client, "Ocio"))
    assert suggest(client, "  cafe de la ESQUINA ") == cat(client, "Ocio")


def test_prefix_needs_three_letters(client):
    new_expense(client, description="Supermercado Coto")  # Comida
    assert suggest(client, "sup") == cat(client, "Comida")
    assert suggest(client, "su") is None


def test_same_first_word(client):
    new_expense(client, description="Supermercado Coto", category_id=cat(client, "Hogar"))
    assert suggest(client, "Supermercado Día") == cat(client, "Hogar")


def test_exact_match_beats_prefix(client):
    # Por prefijo ganaría Hogar (2 contra 1), pero hay una descripción idéntica
    new_expense(client, description="Nafta YPF", category_id=cat(client, "Hogar"))
    new_expense(client, description="Nafta Shell", category_id=cat(client, "Hogar"))
    new_expense(client, description="Nafta", category_id=cat(client, "Transporte"))
    assert suggest(client, "nafta") == cat(client, "Transporte")


def test_most_used_category_wins(client):
    for _ in range(2):
        new_expense(client, description="Farmacia", category_id=cat(client, "Ocio"), date="2026-01-05")
    new_expense(client, description="Farmacia", category_id=cat(client, "Hogar"), date="2026-09-05")
    assert suggest(client, "Farmacia") == cat(client, "Ocio")


def test_tie_goes_to_most_recent(client):
    new_expense(client, description="Regalo", category_id=cat(client, "Hogar"), date="2026-01-05")
    new_expense(client, description="Regalo", category_id=cat(client, "Otros"), date="2026-09-05")
    assert suggest(client, "regalo") == cat(client, "Otros")


def test_nothing_similar_or_empty(client):
    new_expense(client, description="Almuerzo")
    assert suggest(client, "Taxi") is None
    assert suggest(client, "") is None
    assert suggest(client, "   ") is None


def test_respects_kind(client):
    # El ingreso "Venta" no le sugiere nada a un gasto "Venta", y al revés
    new_income(client, description="Venta bici", category_id=cat(client, "Otros", "income"))
    assert suggest(client, "Venta bici") is None
    new_expense(client, description="Venta bici")  # Comida
    assert suggest(client, "Venta bici", "incomes") == cat(client, "Otros", "income")
    assert suggest(client, "Venta bici") == cat(client, "Comida")


def test_never_uses_other_users_history(client, other_client):
    new_expense(other_client, description="Gimnasio", category_id=cat(other_client, "Ocio"))
    assert suggest(client, "Gimnasio") is None
    assert suggest(other_client, "Gimnasio") == cat(other_client, "Ocio")


@pytest.mark.parametrize("path", ["expenses", "incomes"])
def test_description_too_long(client, path):
    response = client.get(f"/api/{path}/suggest-category", query_string={"description": "x" * 201})
    assert response.status_code == 400
    assert "description" in response.json["errors"]


@pytest.mark.parametrize("path", ["expenses", "incomes"])
def test_requires_login(app, path):
    response = app.test_client().get(f"/api/{path}/suggest-category?description=x")
    assert response.status_code == 401
