"""Multimoneda: cuentas en otra moneda, conversión a la moneda principal y cotizaciones
(app/rates.py). Las APIs de cotización se reemplazan por `fake_api`: nunca se sale a
internet."""
from datetime import date, timedelta
from decimal import Decimal

import pytest

from app import db, rates
from app.models import ExchangeRate, Expense
from helpers import cat, new_expense, new_income

TODAY = date.today()

# 1 USD = 1500 ARS (blue) / 1000 ARS (oficial); 1 USD = 0.9 EUR
BLUE, OFICIAL, USD_EUR = "1500", "1000", "0.9"


class FakeApi:
    """Reemplazo de `rates._http_get_json`: responde según la URL y cuenta los pedidos."""

    def __init__(self):
        self.calls = []
        self.offline = False
        self.missing_days = set()

    def __call__(self, url):
        self.calls.append(url)
        if self.offline:
            raise OSError("sin conexión")
        if "argentinadatos" in url:
            casa, y, m, d = url.rsplit("/", 4)[-4:]
            if date(int(y), int(m), int(d)) in self.missing_days:
                raise rates.NoData
            return {"casa": casa, "compra": 1, "venta": {"blue": BLUE, "oficial": OFICIAL}.get(casa, "1200")}
        if "frankfurter" in url:
            assert "base=USD" in url
            quote = url.rsplit("symbols=", 1)[1]
            if quote != "EUR":
                raise rates.NoData
            return {"amount": 1.0, "base": "USD", "rates": {"EUR": float(USD_EUR)}}
        raise AssertionError(f"URL inesperada: {url}")


@pytest.fixture
def fake_api(app, monkeypatch):
    api = FakeApi()
    monkeypatch.setattr(rates, "_http_get_json", api)
    app.config["EXCHANGE_RATES_ONLINE"] = True
    return api


@pytest.fixture
def eur_client(client):
    """Ana con el euro como moneda principal (su "Cuenta principal" pasa a EUR)."""
    assert client.patch("/api/profile", json={"name": "", "currency": "EUR"}).status_code == 200
    return client


def new_account(client, name, currency, **extra):
    response = client.post(
        "/api/accounts", json={"name": name, "kind": "bank", "currency": currency, **extra}
    )
    assert response.status_code == 201, response.json
    return response.json


def account_by_name(client, name):
    return next(a for a in client.get("/api/accounts").json if a["name"] == name)


# --- app/rates.py ---


def test_rate_same_currency_is_one_without_calling_the_api(app, fake_api):
    assert rates.get_rate(TODAY, "EUR", "EUR", "blue") == 1
    assert fake_api.calls == []


def test_dollar_to_peso_uses_the_chosen_dollar_sell_price(app, fake_api):
    assert rates.get_rate(TODAY, "USD", "ARS", "blue") == Decimal(BLUE)
    assert rates.get_rate(TODAY, "USD", "ARS", "oficial") == Decimal(OFICIAL)
    assert rates.get_rate(TODAY, "ARS", "USD", "oficial") == Decimal("0.001")
    assert any("/blue/" in url for url in fake_api.calls)
    assert any("/oficial/" in url for url in fake_api.calls)


def test_euro_to_peso_goes_through_the_dollar(app, fake_api):
    # 1 EUR = 1/0.9 USD = 1666.67 ARS (blue)
    rate = rates.get_rate(TODAY, "EUR", "ARS", "blue")
    assert rate.quantize(Decimal("0.01")) == Decimal("1666.67")
    assert rates.get_rate(TODAY, "USD", "EUR", "blue") == Decimal(USD_EUR)


def test_rates_are_cached_and_not_asked_twice(app, fake_api):
    rates.get_rate(TODAY, "USD", "ARS", "blue")
    calls = len(fake_api.calls)
    db.session.commit()
    assert rates.get_rate(TODAY, "USD", "ARS", "blue") == Decimal(BLUE)
    assert len(fake_api.calls) == calls
    assert ExchangeRate.query.count() == 1


def test_offline_falls_back_to_the_latest_cached_rate(app, fake_api):
    db.session.add(
        ExchangeRate(
            day=TODAY - timedelta(days=10), base="USD", quote="ARS",
            source="argentinadatos:blue", rate=Decimal("1400"),
        )
    )
    db.session.commit()
    fake_api.offline = True
    assert rates.get_rate(TODAY, "USD", "ARS", "blue") == Decimal("1400")
    # Tras el primer fallo no se vuelve a intentar en el mismo pedido
    calls = len(fake_api.calls)
    rates.get_rate(TODAY - timedelta(days=1), "USD", "ARS", "blue")
    assert len(fake_api.calls) == calls


def test_no_rate_at_all_gives_none(app, fake_api):
    fake_api.offline = True
    assert rates.get_rate(TODAY, "USD", "EUR", "blue") is None


def test_missing_day_looks_back_a_few_days(app, fake_api):
    holiday = TODAY - timedelta(days=5)
    fake_api.missing_days = {holiday, holiday - timedelta(days=1)}
    assert rates.get_rate(holiday, "USD", "ARS", "blue") == Decimal(BLUE)
    assert len([u for u in fake_api.calls if "argentinadatos" in u]) == 3


def test_future_dates_use_todays_rate(app, fake_api):
    rates.get_rate(TODAY + timedelta(days=20), "USD", "ARS", "blue")
    assert all(TODAY.strftime("%Y/%m/%d") in url for url in fake_api.calls)


# --- cuentas ---


def test_accounts_have_a_currency_defaulting_to_the_main_one(eur_client):
    account = eur_client.post("/api/accounts", json={"name": "Efectivo"}).json
    assert account["currency"] == "EUR"
    assert account_by_name(eur_client, "Cuenta principal")["currency"] == "EUR"


def test_account_currency_must_be_supported(eur_client):
    response = eur_client.post("/api/accounts", json={"name": "Libras", "currency": "GBP"})
    assert response.status_code == 400
    assert "currency" in response.json["errors"]


def test_account_currency_cannot_change_once_used(eur_client, fake_api):
    account = new_account(eur_client, "Dólares", "USD")
    assert eur_client.put(f"/api/accounts/{account['id']}", json={"currency": "ARS"}).status_code == 200
    new_expense(eur_client, account_id=account["id"], exchange_rate="0.0006")
    response = eur_client.put(f"/api/accounts/{account['id']}", json={"currency": "USD"})
    assert response.status_code == 409


def test_balances_stay_in_the_account_currency_with_a_base_equivalent(eur_client, fake_api):
    account = new_account(eur_client, "Dólares", "USD", initial_balance="1000")
    new_expense(eur_client, account_id=account["id"], amount="100", date=TODAY.isoformat())
    listed = account_by_name(eur_client, "Dólares")
    assert listed["balance"] == "900.00"
    assert listed["base_balance"] == "810.00"  # 900 × 0.9
    assert account_by_name(eur_client, "Cuenta principal")["base_balance"] == "0.00"


# --- gastos e ingresos ---


def test_movement_in_another_currency_stores_rate_and_base_amount(eur_client, fake_api):
    account = new_account(eur_client, "Pesos", "ARS")
    response = new_expense(eur_client, account_id=account["id"], amount="15000", date=TODAY.isoformat())
    assert response.status_code == 201
    body = response.json
    assert body["currency"] == "ARS"
    assert body["amount"] == "15000.00"
    # 1 ARS = 0.9 / 1500 EUR = 0.0006
    assert Decimal(body["exchange_rate"]) == Decimal("0.0006")
    assert body["base_amount"] == "9.00"


def test_manual_rate_wins_over_the_api(eur_client, fake_api):
    account = new_account(eur_client, "Dólares", "USD")
    body = new_expense(eur_client, account_id=account["id"], amount="50", exchange_rate="0.95").json
    assert body["exchange_rate"] == "0.9500000000"
    assert body["base_amount"] == "47.50"


def test_main_currency_movements_ignore_any_rate(eur_client):
    body = new_expense(eur_client, amount="20", exchange_rate="3").json
    assert body["exchange_rate"] == "1.0000000000"
    assert body["base_amount"] == "20.00"


def test_without_any_rate_the_movement_is_rejected(eur_client, fake_api):
    # Sin conexión desde el principio: crear la cuenta tampoco guarda ninguna cotización
    fake_api.offline = True
    account = new_account(eur_client, "Dólares", "USD")
    assert account["base_balance"] is None
    response = new_expense(eur_client, account_id=account["id"])
    assert response.status_code == 400
    assert "exchange_rate" in response.json["errors"]


@pytest.mark.parametrize("bad", ["0", "-1", "abc", True])
def test_invalid_rate_is_rejected(eur_client, bad):
    response = new_expense(eur_client, exchange_rate=bad)
    assert response.status_code == 400
    assert "exchange_rate" in response.json["errors"]


def test_editing_recomputes_the_base_amount(eur_client, fake_api):
    account = new_account(eur_client, "Dólares", "USD")
    expense = new_expense(eur_client, account_id=account["id"], amount="10", date=TODAY.isoformat()).json
    body = {
        "amount": "20",
        "description": "Más caro",
        "date": TODAY.isoformat(),
        "category_id": expense["category_id"],
        "account_id": account["id"],
    }
    updated = eur_client.put(f"/api/expenses/{expense['id']}", json=body).json
    assert updated["base_amount"] == "18.00"


def test_summary_history_and_filters_use_the_main_currency(eur_client, fake_api):
    account = new_account(eur_client, "Pesos", "ARS")
    month = TODAY.strftime("%Y-%m")
    new_expense(eur_client, account_id=account["id"], amount="15000", date=TODAY.isoformat())
    new_expense(eur_client, amount="1", date=TODAY.isoformat())
    new_income(eur_client, account_id=account["id"], amount="150000", date=TODAY.isoformat())

    summary = eur_client.get(f"/api/summary?month={month}").json
    assert summary["total"] == "10.00"  # 9 + 1
    assert summary["income_total"] == "90.00"
    assert summary["by_category"][0]["total"] == "10.00"

    history = eur_client.get(f"/api/summary/history?granularity=month&periods=1&end={TODAY}").json
    assert history["periods"][0]["expense_total"] == "10.00"

    # 15000 ARS = 9 EUR: entra en "más de 5 €"
    listed = eur_client.get("/api/expenses?min_amount=5").json
    assert [e["amount"] for e in listed] == ["15000.00"]


def test_export_has_base_and_original_amounts(eur_client, fake_api):
    account = new_account(eur_client, "Pesos", "ARS")
    new_expense(eur_client, account_id=account["id"], amount="15000", date=TODAY.isoformat())
    text = eur_client.get("/api/expenses/export").data.decode("utf-8-sig")
    header, row = [line.split(";") for line in text.strip().split("\r\n")]
    assert header[4] == "Monto (EUR)" and header[6:] == ["Monto original", "Moneda"]
    assert row[4] == "9,00" and row[6:] == ["15000,00", "ARS"]


# --- transferencias ---


def test_transfer_between_currencies_uses_to_amount(eur_client, fake_api):
    pesos = new_account(eur_client, "Pesos", "ARS", initial_balance="2000000")
    dollars = new_account(eur_client, "Dólares", "USD")
    response = eur_client.post(
        "/api/transfers",
        json={
            "amount": "1680000",
            "to_amount": "1000",
            "date": TODAY.isoformat(),
            "from_account_id": pesos["id"],
            "to_account_id": dollars["id"],
        },
    )
    assert response.status_code == 201
    assert response.json["to_amount"] == "1000.00"
    assert response.json["to_currency"] == "USD"
    assert account_by_name(eur_client, "Pesos")["balance"] == "320000.00"
    assert account_by_name(eur_client, "Dólares")["balance"] == "1000.00"


def test_transfer_between_currencies_without_to_amount_uses_the_rate(eur_client, fake_api):
    pesos = new_account(eur_client, "Pesos", "ARS")
    dollars = new_account(eur_client, "Dólares", "USD")
    body = eur_client.post(
        "/api/transfers",
        json={
            "amount": "150",
            "date": TODAY.isoformat(),
            "from_account_id": dollars["id"],
            "to_account_id": pesos["id"],
        },
    ).json
    assert body["to_amount"] == "225000.00"


def test_transfer_in_the_same_currency_ignores_to_amount(eur_client):
    other = new_account(eur_client, "Ahorro", "EUR")
    main = account_by_name(eur_client, "Cuenta principal")
    body = eur_client.post(
        "/api/transfers",
        json={
            "amount": "100",
            "to_amount": "999",
            "date": TODAY.isoformat(),
            "from_account_id": main["id"],
            "to_account_id": other["id"],
        },
    ).json
    assert body["to_amount"] == "100.00"
    assert account_by_name(eur_client, "Ahorro")["balance"] == "100.00"


# --- perfil ---


def test_changing_main_currency_relabels_single_currency_accounts(client):
    assert account_by_name(client, "Cuenta principal")["currency"] == "USD"
    assert client.patch("/api/profile", json={"name": "", "currency": "ARS"}).status_code == 200
    assert account_by_name(client, "Cuenta principal")["currency"] == "ARS"


def test_changing_main_currency_with_foreign_accounts_is_a_conflict(eur_client):
    new_account(eur_client, "Dólares", "USD")
    response = eur_client.patch("/api/profile", json={"name": "", "currency": "ARS"})
    assert response.status_code == 409
    assert eur_client.get("/api/profile").json["currency"] == "EUR"


def test_dollar_type_is_chosen_in_the_profile(eur_client, fake_api):
    assert eur_client.get("/api/profile").json["dollar_rate"] == "blue"
    assert eur_client.patch("/api/profile", json={"name": "", "dollar_rate": "cripto"}).status_code == 400
    assert eur_client.patch("/api/profile", json={"name": "", "dollar_rate": "oficial"}).status_code == 200
    pesos = new_account(eur_client, "Pesos", "ARS")
    body = new_expense(eur_client, account_id=pesos["id"], amount="10000", date=TODAY.isoformat()).json
    assert body["base_amount"] == "9.00"  # 10000 / 1000 × 0.9


# --- recurrentes y cuotas ---


def test_recurring_in_another_currency_generates_converted_rows(eur_client, fake_api):
    dollars = new_account(eur_client, "Dólares", "USD")
    response = eur_client.post(
        "/api/recurring",
        json={
            "kind": "expense",
            "amount": "10",
            "description": "Streaming",
            "category_id": cat(eur_client, "Ocio"),
            "day_of_month": 1,
            "account_id": dollars["id"],
        },
    )
    assert response.status_code == 201
    assert response.json["currency"] == "USD"
    generated = eur_client.get("/api/expenses?q=Streaming").json
    assert [(g["amount"], g["base_amount"]) for g in generated] == [("10.00", "9.00")]


def test_recurring_in_another_currency_needs_a_rate(eur_client, fake_api):
    fake_api.offline = True
    dollars = new_account(eur_client, "Dólares", "USD")
    response = eur_client.post(
        "/api/recurring",
        json={
            "kind": "expense",
            "amount": "10",
            "description": "Streaming",
            "category_id": cat(eur_client, "Ocio"),
            "day_of_month": 1,
            "account_id": dollars["id"],
        },
    )
    assert response.status_code == 400
    assert "account_id" in response.json["errors"]


def test_installments_in_another_currency_are_converted(eur_client, fake_api):
    card = new_account(eur_client, "Visa", "ARS")
    response = eur_client.post(
        "/api/installments",
        json={
            "description": "Heladera",
            "total_amount": "300000",
            "installments": 3,
            "first_date": TODAY.isoformat(),
            "category_id": cat(eur_client, "Hogar"),
            "account_id": card["id"],
        },
    )
    assert response.status_code == 201
    cuota = Expense.query.filter_by(installment_plan_id=response.json["id"]).one()
    assert cuota.amount == Decimal("100000.00")
    assert cuota.base_amount == Decimal("60.00")


def test_upcoming_includes_currency_and_estimated_base_amount(eur_client, fake_api):
    dollars = new_account(eur_client, "Dólares", "USD")
    eur_client.post(
        "/api/recurring",
        json={
            "kind": "expense",
            "amount": "10",
            "description": "Semanal",
            "category_id": cat(eur_client, "Ocio"),
            "frequency": "weekly",
            "day_of_week": TODAY.weekday(),
            "account_id": dollars["id"],
        },
    )
    item = eur_client.get("/api/recurring/upcoming?days=3").json[0]
    assert (item["currency"], item["amount"], item["base_amount"]) == ("USD", "10.00", "9.00")


# --- metas ---


def test_goal_currency_follows_the_linked_account(eur_client, fake_api):
    dollars = new_account(eur_client, "Dólares", "USD", initial_balance="500")
    linked = eur_client.post(
        "/api/goals", json={"name": "Viaje", "target_amount": "1000", "account_id": dollars["id"]}
    ).json
    virtual = eur_client.post("/api/goals", json={"name": "Colchón", "target_amount": "1000"}).json
    assert (linked["currency"], linked["saved"]) == ("USD", "500.00")
    assert virtual["currency"] == "EUR"


# --- GET /api/rates ---


def test_rates_endpoint(eur_client, fake_api):
    body = eur_client.get(f"/api/rates?from=USD&date={TODAY}").json
    assert body == {"from": "USD", "to": "EUR", "date": TODAY.isoformat(), "rate": "0.9000000000"}
    assert eur_client.get("/api/rates?from=GBP").status_code == 400
    fake_api.offline = True
    # Sin conexión: la cotización guardada antes sirve de respaldo para otra fecha
    assert eur_client.get("/api/rates?from=USD&date=2020-01-01").json["rate"] == "0.9000000000"
    assert eur_client.get("/api/rates?from=ARS").json["rate"] is None


def test_rates_endpoint_requires_login(app):
    assert app.test_client().get("/api/rates?from=USD").status_code == 401
