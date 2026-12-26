"""Abusos posibles con el registro abierto: llenar la base, bloquear a otros, esquivar límites."""

from datetime import date, timedelta

import pytest
from helpers import PASSWORD, TEST_DB_URL, cat, login, new_expense, new_income, register

from app import client_ip, create_app, db, limiter, quotas
from app.models import (
    Account,
    Category,
    Expense,
    GoalContribution,
    Income,
    InstallmentPlan,
    RecurringTransaction,
    SavingsGoal,
    Transfer,
)


@pytest.fixture
def limited():
    """App con los límites de intentos encendidos."""
    app = create_app(
        {
            "SQLALCHEMY_DATABASE_URI": TEST_DB_URL,
            "TESTING": True,
            "SECRET_KEY": "clave-de-tests",
            "RATELIMIT_ENABLED": True,
            "EXCHANGE_RATES_ONLINE": False,
        }
    )
    with app.app_context():
        db.create_all()
        limiter._storage_dead = False  # `limiter` es global: otro test pudo dejarlo en memoria
        yield app
        db.session.remove()
        db.drop_all()


def set_quota(monkeypatch, model, limit):
    monkeypatch.setitem(quotas.QUOTAS, model, (limit, "filas"))


def recurring(client, **overrides):
    body = {
        "kind": "expense",
        "amount": "1",
        "description": "Semanal",
        "category_id": cat(client, "Comida"),
        "frequency": "weekly",
        "day_of_week": 0,
        **overrides,
    }
    return client.post("/api/recurring", json=body)


# --- Llenar la base ---


@pytest.mark.parametrize("start", ["0001-01-01", "1900-01-01", "2016-01-01"])
def test_una_recurrente_no_puede_empezar_hace_siglos(client, start):
    response = recurring(client, start_date=start)
    assert response.status_code == 400
    assert "start_date" in response.json["errors"]
    assert Expense.query.count() == 0


def test_al_editar_se_puede_conservar_un_inicio_viejo(client):
    created = recurring(client).json
    template = db.session.get(RecurringTransaction, created["id"])
    template.start_date = date(2010, 1, 4)
    db.session.commit()
    body = {k: created[k] for k in ("kind", "amount", "description", "category_id", "frequency")}
    body["day_of_week"] = 0
    url = f"/api/recurring/{created['id']}"
    assert client.put(url, json=body | {"start_date": "2010-01-04"}).status_code == 200
    assert client.put(url, json=body).status_code == 200
    assert client.put(url, json=body | {"start_date": "2009-01-05"}).status_code == 400


def test_lo_generado_se_corta_en_el_tope(client, monkeypatch):
    set_quota(monkeypatch, Expense, 10)
    start = (date.today() - timedelta(days=365)).isoformat()
    assert recurring(client, start_date=start).status_code == 201
    assert Expense.query.count() == 10
    plan = {
        "total_amount": "100",
        "installments": 12,
        "description": "Silla",
        "first_date": start,
        "category_id": cat(client, "Comida"),
    }
    assert client.post("/api/installments", json=plan).status_code == 409
    set_quota(monkeypatch, Expense, 13)
    assert client.post("/api/installments", json=plan).status_code == 201
    assert Expense.query.count() == 13


def test_cada_tabla_tiene_su_tope(client, monkeypatch):
    main = client.get("/api/accounts").json[0]["id"]
    bank = client.post("/api/accounts", json={"name": "Banco", "kind": "bank"}).json["id"]
    goal = client.post("/api/goals", json={"name": "Viaje", "target_amount": "9"}).json["id"]
    move = {"from_account_id": main, "to_account_id": bank, "amount": "5", "date": "2026-09-01"}
    plan = {
        "total_amount": "10",
        "installments": 2,
        "description": "Silla",
        "first_date": "2026-09-01",
        "category_id": cat(client, "Comida"),
    }
    creations = {
        Expense: lambda: new_expense(client),
        Income: lambda: new_income(client),
        Transfer: lambda: client.post("/api/transfers", json=move),
        InstallmentPlan: lambda: client.post("/api/installments", json=plan),
        RecurringTransaction: lambda: recurring(client),
        Category: lambda: client.post("/api/categories", json={"name": "Z", "kind": "expense"}),
        Account: lambda: client.post("/api/accounts", json={"name": "Z", "kind": "cash"}),
        SavingsGoal: lambda: client.post("/api/goals", json={"name": "Z", "target_amount": "9"}),
        GoalContribution: lambda: client.post(
            f"/api/goals/{goal}/contributions", json={"amount": "1", "date": "2026-09-01"}
        ),
    }
    assert set(creations) == set(quotas.QUOTAS)
    for model, create in creations.items():
        with monkeypatch.context() as patch:
            set_quota(patch, model, 0)
            response = create()
            assert (response.status_code, list(response.json["errors"])) == (409, ["quota"]), model
        assert create().status_code == 201, model


def test_el_tope_es_de_cada_usuario(client, other_client, monkeypatch):
    set_quota(monkeypatch, Expense, 1)
    assert new_expense(client).status_code == 201
    assert new_expense(client).status_code == 409
    assert new_expense(other_client).status_code == 201


def test_pedidos_enormes_se_rechazan(client):
    assert new_expense(client, description="x" * 70_000).status_code == 413


# --- Límites de intentos ---


def bad_logins(client, count, email="ana@example.com", **kwargs):
    body = {"email": email, "password": "una-clave-mala-123"}
    return [client.post("/api/auth/login", json=body, **kwargs).status_code for _ in range(count)]


def test_nadie_puede_bloquear_el_login_de_un_navegador_conocido(limited):
    owner, attacker = limited.test_client(), limited.test_client()
    register(owner, "ana@example.com")
    assert login(owner, "ana@example.com").status_code == 200
    owner.post("/api/auth/logout")

    assert bad_logins(attacker, 40)[-1] == 429
    assert login(limited.test_client(), "ana@example.com").status_code == 429
    assert login(owner, "ana@example.com").status_code == 200
    # La cookie no da intentos ilimitados, ni sirve para otra cuenta
    assert bad_logins(owner, 12)[-1] == 429
    assert bad_logins(owner, 12, email="bea@example.com")[-1] == 429


def test_la_cookie_de_dispositivo_no_da_acceso_ni_revela_el_email(limited):
    client = limited.test_client()
    register(client, "ana@example.com")
    response = login(client, "ana@example.com")
    header = next(h for h in response.headers.getlist("Set-Cookie") if "dispositivo=" in h)
    assert "HttpOnly" in header and "SameSite=Lax" in header
    assert "ana" not in header.split(";")[0]
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401


def test_una_cookie_falsa_no_da_otro_contador(limited):
    client = limited.test_client()
    statuses = []
    for i in range(12):
        client.set_cookie("dispositivo", f"falsa-{i}", path="/api/auth")
        statuses += bad_logins(client, 1)
    assert statuses[-1] == 429


def test_en_vercel_el_login_se_cuenta_por_ip_con_un_tope_por_cuenta(limited):
    limited.config["ON_VERCEL"] = True
    client = limited.test_client()

    def from_ip(n, count):
        return bad_logins(client, count, headers={"X-Vercel-Forwarded-For": f"203.0.113.{n}"})

    assert from_ip(1, 11) == [401] * 10 + [429]
    assert from_ip(2, 1) == [401]  # otra IP no queda bloqueada por la primera
    statuses = [status for n in range(3, 9) for status in from_ip(n, 5)]
    assert statuses[-1] == 429  # repartido entre muchas IP también se frena


def test_las_ipv6_de_una_misma_conexion_cuentan_como_una(app):
    app.config["ON_VERCEL"] = True

    def key(ip):
        with app.test_request_context(headers={"X-Vercel-Forwarded-For": ip}):
            return client_ip()

    assert key("2001:db8:1:2::1") == key("2001:db8:1:2:ffff::9")
    assert key("2001:db8:1:2::1") != key("2001:db8:1:3::1")
    assert key("203.0.113.7") == "203.0.113.7"


@pytest.mark.parametrize(
    "body",
    ["[1]", '"x"', "3", '{"email": "\\ud800a@b.co", "password": "x"}', '{"email": "a\\u0000@b.co"}'],
)
def test_un_pedido_raro_no_apaga_el_contador_compartido(limited, body):
    client = limited.test_client()
    for path in ("login", "register", "forgot-password", "resend-verification"):
        response = client.post(f"/api/auth/{path}", data=body, content_type="application/json")
        assert response.status_code < 500, path
    assert limiter._storage_dead is False


def test_borrar_la_cuenta_olvida_el_navegador(limited):
    client = limited.test_client()
    register(client, "ana@example.com")
    login(client, "ana@example.com")
    assert client.get_cookie("dispositivo", path="/api/auth")
    assert client.post("/api/profile/delete", json={"password": PASSWORD}).status_code == 204
    assert client.get_cookie("dispositivo", path="/api/auth") is None
