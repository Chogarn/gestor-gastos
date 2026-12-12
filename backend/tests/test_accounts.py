"""Cuentas (efectivo, banco, tarjeta...), saldos y transferencias entre cuentas."""

from datetime import date

import pytest
from helpers import cat, new_expense, new_income

from app import db
from app.models import RecurringTransaction
from app.recurring import generate_for_template


def accounts(client):
    return {a["name"]: a for a in client.get("/api/accounts").json}


def new_account(client, name, **overrides):
    body = {"name": name, "kind": "bank", "initial_balance": "0"}
    body.update(overrides)
    return client.post("/api/accounts", json=body)


def account_id(client, name):
    return accounts(client)[name]["id"]


def balance(client, name):
    return accounts(client)[name]["balance"]


def transfer(client, from_name, to_name, amount="100", **overrides):
    body = {
        "from_account_id": account_id(client, from_name),
        "to_account_id": account_id(client, to_name),
        "amount": amount,
        "date": "2026-09-15",
    }
    body.update(overrides)
    return client.post("/api/transfers", json=body)


# --- Cuentas ---


def test_new_user_gets_a_default_account(client):
    assert list(accounts(client)) == ["Cuenta principal"]
    assert balance(client, "Cuenta principal") == "0.00"


def test_create_account(client):
    response = new_account(client, "Banco", kind="bank", initial_balance="1500.5")
    assert response.status_code == 201
    assert response.json["name"] == "Banco"
    assert response.json["kind"] == "bank"
    assert response.json["initial_balance"] == "1500.50"
    assert response.json["balance"] == "1500.50"
    assert list(accounts(client)) == ["Cuenta principal", "Banco"]


def test_negative_initial_balance_is_allowed(client):
    # Una tarjeta de crédito que ya arranca con deuda
    assert new_account(client, "Tarjeta", kind="card", initial_balance="-320").status_code == 201
    assert balance(client, "Tarjeta") == "-320.00"


@pytest.mark.parametrize(
    "body,field",
    [
        ({"name": "", "kind": "bank"}, "name"),
        ({"name": "x" * 51, "kind": "bank"}, "name"),
        ({"name": "Banco", "kind": "crypto"}, "kind"),
        ({"name": "Banco", "kind": "bank", "initial_balance": "mucho"}, "initial_balance"),
        ({"name": "Banco", "kind": "bank", "initial_balance": None}, "initial_balance"),
        ({"name": "Banco", "kind": "bank", "initial_balance": "Infinity"}, "initial_balance"),
    ],
)
def test_account_validation(client, body, field):
    response = client.post("/api/accounts", json=body)
    assert response.status_code == 400
    assert field in response.json["errors"]


def test_account_name_is_unique_per_user(client, other_client):
    assert new_account(client, "Banco").status_code == 201
    assert new_account(client, "Banco").status_code == 409
    # Otro usuario puede tener una con el mismo nombre
    assert new_account(other_client, "Banco").status_code == 201


def test_update_account_only_touches_given_fields(client):
    new_account(client, "Banco", initial_balance="100")
    bank = account_id(client, "Banco")
    response = client.put(f"/api/accounts/{bank}", json={"name": "Banco Nación"})
    assert response.status_code == 200
    assert response.json["kind"] == "bank"
    assert response.json["initial_balance"] == "100.00"

    response = client.put(f"/api/accounts/{bank}", json={"initial_balance": "250"})
    assert response.json["name"] == "Banco Nación"
    assert response.json["balance"] == "250.00"


def test_rename_account_to_existing_name_conflicts(client):
    new_account(client, "Banco")
    bank = account_id(client, "Banco")
    response = client.put(f"/api/accounts/{bank}", json={"name": "Cuenta principal"})
    assert response.status_code == 409
    # Ponerle el mismo nombre que ya tiene no es un conflicto
    assert client.put(f"/api/accounts/{bank}", json={"name": "Banco"}).status_code == 200


def test_cannot_touch_other_users_accounts(client, other_client):
    theirs = account_id(other_client, "Cuenta principal")
    assert client.put(f"/api/accounts/{theirs}", json={"name": "Mía"}).status_code == 404
    assert client.delete(f"/api/accounts/{theirs}").status_code == 404
    assert "Cuenta principal" in accounts(other_client)


def test_delete_unused_account(client):
    new_account(client, "Banco")
    assert client.delete(f"/api/accounts/{account_id(client, 'Banco')}").status_code == 204
    assert list(accounts(client)) == ["Cuenta principal"]


def test_cannot_delete_only_account(client):
    response = client.delete(f"/api/accounts/{account_id(client, 'Cuenta principal')}")
    assert response.status_code == 409


@pytest.mark.parametrize("use", ["expense", "income", "transfer", "recurring"])
def test_cannot_delete_account_in_use(client, use):
    new_account(client, "Banco")
    bank = account_id(client, "Banco")
    if use == "expense":
        new_expense(client, account_id=bank)
    elif use == "income":
        new_income(client, account_id=bank)
    elif use == "transfer":
        transfer(client, "Cuenta principal", "Banco")
    else:
        client.post(
            "/api/recurring",
            json={
                "amount": "10",
                "description": "Streaming",
                "category_id": cat(client, "Ocio"),
                "day_of_month": 1,
                "kind": "expense",
                "account_id": bank,
            },
        )
    assert client.delete(f"/api/accounts/{bank}").status_code == 409


# --- Movimientos con cuenta ---


def test_movement_without_account_goes_to_default(client):
    new_account(client, "Banco")
    expense = new_expense(client).json
    assert expense["account_id"] == account_id(client, "Cuenta principal")
    assert expense["account"] == "Cuenta principal"


def test_movement_with_account(client):
    new_account(client, "Banco")
    bank = account_id(client, "Banco")
    created = new_income(client, account_id=bank)
    assert created.status_code == 201
    assert created.json["account"] == "Banco"
    # Editar puede moverlo de cuenta
    income = created.json
    moved = client.put(
        f"/api/incomes/{income['id']}",
        json={**income, "account_id": account_id(client, "Cuenta principal")},
    )
    assert moved.json["account"] == "Cuenta principal"


@pytest.mark.parametrize("value", ["1", True, 1.5])
def test_movement_account_id_must_be_an_integer(client, value):
    response = new_expense(client, account_id=value)
    assert response.status_code == 400
    assert "account_id" in response.json["errors"]


def test_movement_cannot_use_other_users_account(client, other_client):
    theirs = account_id(other_client, "Cuenta principal")
    for response in (new_expense(client, account_id=theirs), new_income(client, account_id=theirs)):
        assert response.status_code == 400
        assert "account_id" in response.json["errors"]
    assert response.status_code == 400
    assert other_client.get("/api/expenses").json == []


def test_filter_movements_by_account(client):
    new_account(client, "Banco")
    bank = account_id(client, "Banco")
    new_expense(client, description="En efectivo")
    new_expense(client, description="Con débito", account_id=bank)
    listed = client.get(f"/api/expenses?account_id={bank}").json
    assert [e["description"] for e in listed] == ["Con débito"]


def test_recurring_generates_into_its_account(client):
    new_account(client, "Banco")
    bank = account_id(client, "Banco")
    created = client.post(
        "/api/recurring",
        json={
            "amount": "2400",
            "description": "Sueldo",
            "category_id": cat(client, "Salario", "income"),
            "day_of_month": 1,
            "kind": "income",
            "account_id": bank,
        },
    )
    assert created.status_code == 201
    assert created.json["account"] == "Banco"

    template = db.session.get(RecurringTransaction, created.json["id"])
    generate_for_template(template, today=date(2099, 1, 1))
    db.session.commit()
    generated = client.get(f"/api/incomes?account_id={bank}").json
    assert len(generated) > 1
    assert {i["account"] for i in generated} == {"Banco"}


def test_recurring_cannot_use_other_users_account(client, other_client):
    response = client.post(
        "/api/recurring",
        json={
            "amount": "10",
            "description": "Streaming",
            "category_id": cat(client, "Ocio"),
            "day_of_month": 1,
            "kind": "expense",
            "account_id": account_id(other_client, "Cuenta principal"),
        },
    )
    assert response.status_code == 400
    assert "account_id" in response.json["errors"]


# --- Saldos y transferencias ---


def test_balance_adds_everything_up(client):
    new_account(client, "Banco", initial_balance="1000")
    new_account(client, "Efectivo", kind="cash", initial_balance="50")
    bank = account_id(client, "Banco")
    new_income(client, amount="2400", account_id=bank)
    new_expense(client, amount="300.25", account_id=bank)
    new_expense(client, amount="20", account_id=account_id(client, "Efectivo"))
    transfer(client, "Banco", "Efectivo", amount="200")

    # 1000 + 2400 - 300,25 - 200
    assert balance(client, "Banco") == "2899.75"
    # 50 - 20 + 200
    assert balance(client, "Efectivo") == "230.00"
    assert balance(client, "Cuenta principal") == "0.00"


def test_balances_ignore_other_users(client, other_client):
    new_income(other_client, amount="999")
    assert balance(client, "Cuenta principal") == "0.00"
    assert balance(other_client, "Cuenta principal") == "999.00"


def test_transfer_is_not_an_expense_or_income(client):
    new_account(client, "Banco")
    transfer(client, "Banco", "Cuenta principal", amount="500")
    summary = client.get("/api/summary?month=2026-09").json
    assert summary["total"] == "0"
    assert summary["income_total"] == "0"
    assert client.get("/api/expenses").json == []


def test_transfer_crud(client):
    new_account(client, "Banco")
    created = transfer(client, "Banco", "Cuenta principal", amount="80", description="Cajero")
    assert created.status_code == 201
    body = created.json
    assert (body["from_account"], body["to_account"]) == ("Banco", "Cuenta principal")
    assert body["description"] == "Cajero"

    updated = client.put(f"/api/transfers/{body['id']}", json={**body, "amount": "120"})
    assert updated.status_code == 200
    assert balance(client, "Banco") == "-120.00"

    assert client.delete(f"/api/transfers/{body['id']}").status_code == 204
    assert balance(client, "Banco") == "0.00"
    assert client.get("/api/transfers").json == []


def test_transfer_description_defaults(client):
    new_account(client, "Banco")
    assert transfer(client, "Banco", "Cuenta principal").json["description"] == "Transferencia"


def test_list_transfers_filters(client):
    new_account(client, "Banco")
    new_account(client, "Efectivo")
    transfer(client, "Banco", "Efectivo", date="2026-09-10", description="sept")
    transfer(client, "Cuenta principal", "Banco", date="2026-10-02", description="oct")
    transfer(client, "Cuenta principal", "Efectivo", date="2026-10-05", description="otra")

    all_of_them = client.get("/api/transfers").json
    assert [t["description"] for t in all_of_them] == ["otra", "oct", "sept"]
    assert [t["description"] for t in client.get("/api/transfers?month=2026-09").json] == ["sept"]
    bank = account_id(client, "Banco")
    by_account = client.get(f"/api/transfers?account_id={bank}").json
    assert [t["description"] for t in by_account] == ["oct", "sept"]


@pytest.mark.parametrize(
    "overrides,field",
    [
        ({"amount": "0"}, "amount"),
        ({"amount": "-5"}, "amount"),
        ({"date": "ayer"}, "date"),
        ({"description": "x" * 201}, "description"),
        ({"from_account_id": "1"}, "from_account_id"),
    ],
)
def test_transfer_validation(client, overrides, field):
    new_account(client, "Banco")
    response = transfer(client, "Banco", "Cuenta principal", **overrides)
    assert response.status_code == 400
    assert field in response.json["errors"]


def test_transfer_to_same_account_is_rejected(client):
    response = transfer(client, "Cuenta principal", "Cuenta principal")
    assert response.status_code == 400
    assert "to_account_id" in response.json["errors"]


def test_transfer_cannot_involve_other_users_accounts(client, other_client):
    theirs = account_id(other_client, "Cuenta principal")
    response = transfer(client, "Cuenta principal", "Cuenta principal", to_account_id=theirs)
    assert response.status_code == 400
    assert "to_account_id" in response.json["errors"]
    assert balance(other_client, "Cuenta principal") == "0.00"


def test_cannot_touch_other_users_transfers(client, other_client):
    new_account(other_client, "Banco")
    theirs = transfer(other_client, "Banco", "Cuenta principal").json
    assert client.put(f"/api/transfers/{theirs['id']}", json=theirs).status_code == 404
    assert client.delete(f"/api/transfers/{theirs['id']}").status_code == 404
    assert client.get("/api/transfers").json == []
