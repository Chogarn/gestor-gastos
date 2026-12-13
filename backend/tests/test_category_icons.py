import pytest

from helpers import cat, new_expense, new_income


def category(client, category_id):
    return next(c for c in client.get("/api/categories").json if c["id"] == category_id)


def test_default_categories_come_with_icons(client):
    expenses = {c["name"]: c["icon"] for c in client.get("/api/categories?kind=expense").json}
    incomes = {c["name"]: c["icon"] for c in client.get("/api/categories?kind=income").json}
    assert expenses == {"Comida": "🍔", "Transporte": "🚌", "Hogar": "🏠", "Ocio": "🎬", "Otros": "📦"}
    # "Otros" de ingresos tiene su propio ícono: son listas independientes
    assert incomes == {"Salario": "💼", "Freelance": "💻", "Inversiones": "📈", "Otros": "💰"}


def test_create_with_and_without_icon(client):
    with_icon = client.post("/api/categories", json={"name": "Salud", "icon": "💊"})
    assert with_icon.status_code == 201
    assert with_icon.json["icon"] == "💊"

    without = client.post("/api/categories", json={"name": "Mascotas"})
    assert without.status_code == 201
    assert without.json["icon"] is None


def test_icon_with_several_code_points(client):
    # Banderas y familias son varios puntos de código: entran mientras no pasen de 16
    response = client.post("/api/categories", json={"name": "Viajes", "icon": " 🇦🇷 "})
    assert response.status_code == 201
    assert response.json["icon"] == "🇦🇷"
    family = client.post("/api/categories", json={"name": "Familia", "icon": "👨‍👩‍👧"})
    assert family.status_code == 201


@pytest.mark.parametrize("icon", ["ab", "🍔 🍕", "🍔" * 17, 5, ["🍔"]])
def test_icon_validation(client, icon):
    response = client.post("/api/categories", json={"name": "Salud", "icon": icon})
    assert response.status_code == 400
    assert "icon" in response.json["errors"]
    # Nada se creó
    assert "Salud" not in {c["name"] for c in client.get("/api/categories").json}


def test_update_icon_only_touches_icon(client):
    category_id = cat(client, "Comida")
    client.put(f"/api/categories/{category_id}", json={"budget": "300"})

    response = client.put(f"/api/categories/{category_id}", json={"icon": "🥗"})
    assert response.status_code == 200
    assert response.json == {**response.json, "name": "Comida", "budget": "300.00", "icon": "🥗"}

    # null o vacío lo quitan
    assert client.put(f"/api/categories/{category_id}", json={"icon": None}).json["icon"] is None
    client.put(f"/api/categories/{category_id}", json={"icon": "🥗"})
    assert client.put(f"/api/categories/{category_id}", json={"icon": "  "}).json["icon"] is None


def test_invalid_icon_does_not_apply_rename(client):
    category_id = cat(client, "Comida")
    response = client.put(f"/api/categories/{category_id}", json={"name": "Mercado", "icon": "abc"})
    assert response.status_code == 400
    assert category(client, category_id)["name"] == "Comida"


def test_income_categories_can_have_icons(client):
    category_id = cat(client, "Salario", "income")
    assert client.put(f"/api/categories/{category_id}", json={"icon": "🏦"}).json["icon"] == "🏦"


def test_icon_is_per_user(client, other_client):
    category_id = cat(client, "Comida")
    assert other_client.put(f"/api/categories/{category_id}", json={"icon": "🥗"}).status_code == 404
    assert category(client, category_id)["icon"] == "🍔"


def test_movements_and_summary_carry_the_icon(client):
    new_expense(client, date="2026-09-10")
    new_income(client, date="2026-09-01")

    expense = client.get("/api/expenses?month=2026-09").json[0]
    assert expense["category"] == "Comida"
    assert expense["category_icon"] == "🍔"
    assert client.get("/api/incomes?month=2026-09").json[0]["category_icon"] == "💼"

    summary = client.get("/api/summary?month=2026-09").json
    assert summary["by_category"][0]["icon"] == "🍔"
    assert summary["income_by_category"][0]["icon"] == "💼"

    # Cambiar el ícono se ve en los movimientos sin tocarlos (se lee por la relación)
    client.put(f"/api/categories/{cat(client, 'Comida')}", json={"icon": None})
    assert client.get("/api/expenses?month=2026-09").json[0]["category_icon"] is None
