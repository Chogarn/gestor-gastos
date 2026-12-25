"""Descargar todos los datos y eliminar la cuenta."""

import json

import pytest
from helpers import PASSWORD, cat, login, new_expense, new_income, register

from app import client_ip, db
from app.models import User


def fill(client):
    """Un dato de cada tipo, para que ninguna tabla quede sin probar."""
    main = client.get("/api/accounts").json[0]["id"]
    bank = client.post("/api/accounts", json={"name": "Banco", "kind": "bank"}).json["id"]
    food = cat(client, "Comida")
    created = [
        new_expense(client, description="Pan ñandú"),
        new_income(client),
        client.post(
            "/api/transfers",
            json={
                "from_account_id": main,
                "to_account_id": bank,
                "amount": "5",
                "date": "2026-09-01",
                "description": "Paso",
            },
        ),
        client.post(
            "/api/recurring",
            json={
                "kind": "expense",
                "amount": "9",
                "description": "Streaming",
                "category_id": food,
                "day_of_month": 1,
            },
        ),
        client.post(
            "/api/installments",
            json={
                "total_amount": "100",
                "installments": 3,
                "description": "Silla",
                "first_date": "2026-09-01",
                "category_id": food,
            },
        ),
        client.post("/api/goals", json={"name": "Viaje", "target_amount": "500"}),
    ]
    assert [r.status_code for r in created] == [201] * len(created), [r.json for r in created]
    goal = created[-1].json["id"]
    added = client.post(
        f"/api/goals/{goal}/contributions", json={"amount": "20", "date": "2026-09-01"}
    )
    assert added.status_code == 201


def delete_account(client, password=PASSWORD):
    return client.post("/api/profile/delete", json={"password": password})


def user_rows():
    """{tabla: filas} de todas las tablas menos las que no son de nadie (cotizaciones y contadores
    de intentos)."""
    return {
        table.name: db.session.scalar(db.select(db.func.count()).select_from(table))
        for table in db.metadata.sorted_tables
        if table.name not in ("exchange_rates", "rate_limits")
    }


def test_exportar_trae_todo_y_solo_lo_propio(client, other_client):
    fill(client)
    new_expense(other_client, description="Secreto de Bea")
    response = client.get("/api/profile/export")
    assert response.status_code == 200
    assert "attachment" in response.headers["Content-Disposition"]
    assert response.headers["Cache-Control"] == "no-store"
    text = response.get_data(as_text=True)
    assert "Pan ñandú" in text
    assert "Secreto de Bea" not in text and "bea@example.com" not in text
    assert "password" not in text and User.query.first().password_hash not in text

    data = json.loads(text)
    for key in (
        "accounts",
        "categories",
        "expenses",
        "incomes",
        "transfers",
        "recurring",
        "installment_plans",
        "goals",
    ):
        assert data[key], key
    assert data["user"]["email"] == "ana@example.com"
    assert data["goals"][0]["contributions"][0]["amount"] == "20.00"


def test_eliminar_la_cuenta_borra_todo_y_nada_ajeno(client, other_client, app):
    before = user_rows()  # las dos cuentas recién creadas
    fill(client)
    assert all(user_rows().values()), "fill() tiene que cubrir todas las tablas"
    second_device = app.test_client()
    login(second_device, "ana@example.com")

    assert delete_account(client).status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert second_device.get("/api/auth/me").status_code == 401
    assert login(client, "ana@example.com").status_code == 401

    # Queda exactamente lo de Bea: la mitad de lo que había al principio
    assert user_rows() == {name: count // 2 for name, count in before.items()}
    assert len(other_client.get("/api/categories").json) == 9
    # Y con ese correo se puede empezar de cero
    assert register(app.test_client(), "ana@example.com").status_code == 201


@pytest.mark.parametrize("password", ["otra-cosa-larga", "", None, 5])
def test_eliminar_pide_la_contrasena(client, password):
    response = delete_account(client, password)
    assert response.status_code == 400
    assert "password" in response.json["errors"]
    assert client.get("/api/auth/me").status_code == 200


@pytest.mark.parametrize("method,path", [("get", "export"), ("post", "delete")])
def test_piden_sesion(app, method, path):
    assert getattr(app.test_client(), method)(f"/api/profile/{path}").status_code == 401


def test_la_ip_de_vercel_solo_se_usa_en_vercel(app):
    headers = {"X-Vercel-Forwarded-For": "203.0.113.7"}
    with app.test_request_context(headers=headers, environ_base={"REMOTE_ADDR": "10.0.0.1"}):
        assert client_ip() == "10.0.0.1"
        app.config["ON_VERCEL"] = True
        assert client_ip() == "203.0.113.7"
