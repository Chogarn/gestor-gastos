from datetime import date
from decimal import Decimal

from helpers import cat, new_expense

from app import db
from app.installments import (
    generate_due_installments,
    generate_for_plan,
    installment_amounts,
    installment_date,
)
from app.models import InstallmentPlan


def _month_start(n):
    """Día 1 del mes actual desplazado `n` meses (n puede ser negativo)."""
    today = date.today()
    month = today.month - 1 + n
    return date(today.year + month // 12, month % 12 + 1, 1)


def new_plan(client, **overrides):
    body = {
        "total_amount": "1200",
        "installments": 6,
        "description": "Heladera",
        "first_date": date.today().isoformat(),
        "category_id": cat(client, "Hogar"),
    }
    body.update(overrides)
    return client.post("/api/installments", json=body)


def plan_expenses(client, plan_id):
    return sorted(
        (e for e in client.get("/api/expenses").json if (e["installment"] or {}).get("plan_id") == plan_id),
        key=lambda e: e["installment"]["number"],
    )


# --- cálculo ---


def test_amounts_add_up_exactly():
    amounts = installment_amounts(Decimal("1000"), 3)
    assert amounts == [Decimal("333.34"), Decimal("333.33"), Decimal("333.33")]
    assert sum(amounts) == Decimal("1000")
    assert installment_amounts(Decimal("1200"), 6) == [Decimal("200.00")] * 6


def test_dates_are_monthly_and_clamped():
    first = date(2026, 1, 31)
    assert installment_date(first, 1) == first
    assert installment_date(first, 2) == date(2026, 2, 28)
    assert installment_date(first, 3) == date(2026, 3, 31)
    assert installment_date(first, 13) == date(2027, 1, 31)
    assert installment_date(date(2026, 11, 15), 3) == date(2027, 1, 15)


# --- alta y generación ---


def test_create_generates_only_the_current_installment(client):
    response = new_plan(client)
    assert response.status_code == 201
    plan = response.json
    assert plan["generated"] == 1
    assert plan["pending"] == 5
    assert plan["pending_amount"] == "1000.00"
    assert plan["installment_amount"] == "200.00"
    assert plan["next_date"] == installment_date(date.today(), 2).isoformat()

    [expense] = plan_expenses(client, plan["id"])
    assert expense["amount"] == "200.00"
    assert expense["description"] == "Heladera"
    assert expense["date"] == date.today().isoformat()
    assert expense["installment"] == {"plan_id": plan["id"], "number": 1, "total": 6}


def test_past_purchase_catches_up_missed_installments(client):
    plan = new_plan(client, first_date=_month_start(-3).isoformat()).json
    assert plan["generated"] == 4  # hace 3 meses, hace 2, el pasado y este
    numbers = [e["installment"]["number"] for e in plan_expenses(client, plan["id"])]
    assert numbers == [1, 2, 3, 4]


def test_old_purchase_is_fully_generated(client):
    plan = new_plan(client, first_date=_month_start(-12).isoformat(), installments=3).json
    assert plan["generated"] == 3
    assert plan["pending"] == 0
    assert plan["pending_amount"] == "0"
    assert plan["next_date"] is None


def test_future_purchase_generates_nothing_yet(client):
    plan = new_plan(client, first_date=_month_start(1).isoformat()).json
    assert plan["generated"] == 0
    assert plan["pending_amount"] == "1200.00"
    assert plan_expenses(client, plan["id"]) == []


def test_generation_advances_month_by_month(app, client):
    plan_id = new_plan(client).json["id"]
    plan = db.session.get(InstallmentPlan, plan_id)
    generate_for_plan(plan, today=_month_start(2))
    db.session.commit()
    assert [e["installment"]["number"] for e in plan_expenses(client, plan_id)] == [1, 2, 3]

    # Volver a correrla no duplica nada, y nunca pasa de la última cuota
    generate_due_installments(plan.user_id, today=_month_start(2))
    generate_due_installments(plan.user_id, today=_month_start(40))
    assert len(plan_expenses(client, plan_id)) == 6


def test_installments_count_in_summary_and_balance(client):
    new_plan(client, total_amount="300", installments=3)
    summary = client.get(f"/api/summary?month={date.today():%Y-%m}").json
    assert Decimal(summary["total"]) == Decimal("100")
    [account] = client.get("/api/accounts").json
    assert Decimal(account["balance"]) == Decimal("-100")


def test_list_puts_pending_first(client):
    finished = new_plan(client, description="Vieja", first_date=_month_start(-12).isoformat()).json
    pending = new_plan(client, description="Nueva", first_date=_month_start(-1).isoformat()).json
    ids = [p["id"] for p in client.get("/api/installments").json]
    assert ids == [pending["id"], finished["id"]]


# --- validación y pertenencia ---


def test_validation_errors(client):
    response = client.post(
        "/api/installments",
        json={"total_amount": "0", "installments": 1, "description": "", "first_date": "ayer"},
    )
    assert response.status_code == 400
    assert set(response.json["errors"]) == {
        "total_amount",
        "installments",
        "description",
        "first_date",
        "category_id",
    }
    assert new_plan(client, installments=73).status_code == 400
    assert new_plan(client, installments=True).status_code == 400
    response = new_plan(client, total_amount="0.05", installments=6)
    assert response.json["errors"] == {"total_amount": "Es muy poco para dividirlo en tantas cuotas"}


def test_income_category_rejected(client):
    response = new_plan(client, category_id=cat(client, "Salario", "income"))
    assert response.status_code == 400
    assert "category_id" in response.json["errors"]


def test_plans_are_private(client, other_client):
    plan_id = new_plan(client).json["id"]
    assert other_client.get("/api/installments").json == []
    assert other_client.put(f"/api/installments/{plan_id}", json={}).status_code == 404
    assert other_client.delete(f"/api/installments/{plan_id}").status_code == 404
    response = new_plan(other_client, category_id=cat(client, "Hogar"))
    assert response.status_code == 400


def test_other_users_account_rejected(client, other_client):
    other_account = other_client.get("/api/accounts").json[0]["id"]
    response = new_plan(client, account_id=other_account)
    assert response.status_code == 400
    assert response.json["errors"] == {"account_id": "La cuenta no existe"}


def test_plan_uses_given_account(client):
    card = client.post("/api/accounts", json={"name": "Visa", "kind": "card"}).json["id"]
    plan = new_plan(client, account_id=card).json
    assert plan["account"] == "Visa"
    assert plan_expenses(client, plan["id"])[0]["account_id"] == card


# --- edición y borrado ---


def test_update_regenerates_installments(client):
    plan_id = new_plan(client, first_date=_month_start(-1).isoformat()).json["id"]
    [first, second] = plan_expenses(client, plan_id)
    client.put(f"/api/expenses/{second['id']}", json={**second, "amount": "999"})

    response = client.put(
        f"/api/installments/{plan_id}",
        json={
            "total_amount": "900",
            "installments": 3,
            "description": "Heladera nueva",
            "first_date": _month_start(-1).isoformat(),
            "category_id": cat(client, "Hogar"),
        },
    )
    assert response.status_code == 200
    assert response.json["pending"] == 1
    expenses = plan_expenses(client, plan_id)
    assert [(e["amount"], e["description"]) for e in expenses] == [
        ("300.00", "Heladera nueva"),
        ("300.00", "Heladera nueva"),
    ]


def test_delete_plan_deletes_its_installments(client):
    plan_id = new_plan(client, first_date=_month_start(-2).isoformat()).json["id"]
    new_expense(client)  # un gasto normal, que no se toca
    assert client.delete(f"/api/installments/{plan_id}").status_code == 204
    assert client.get("/api/installments").json == []
    assert [e["description"] for e in client.get("/api/expenses").json] == ["Almuerzo"]


def test_single_installment_cannot_be_deleted_but_can_be_edited(client):
    plan_id = new_plan(client).json["id"]
    [expense] = plan_expenses(client, plan_id)
    response = client.delete(f"/api/expenses/{expense['id']}")
    assert response.status_code == 409
    assert "expense" in response.json["errors"]

    response = client.put(f"/api/expenses/{expense['id']}", json={**expense, "amount": "210"})
    assert response.status_code == 200
    assert response.json["installment"]["number"] == 1


def test_category_and_account_in_use_by_plan(client):
    hogar = cat(client, "Hogar")
    card = client.post("/api/accounts", json={"name": "Visa", "kind": "card"}).json["id"]
    # Compra futura: el plan existe pero todavía no hay ninguna cuota generada
    new_plan(client, account_id=card, first_date=_month_start(2).isoformat())
    assert client.delete(f"/api/categories/{hogar}").status_code == 409
    assert client.delete(f"/api/accounts/{card}").status_code == 409


def test_login_generates_due_installments(app, client):
    plan_id = new_plan(client).json["id"]
    # Simula que la cuota de este mes todavía no se generó (como si el plan viniera de
    # meses anteriores): el siguiente request del día la crea.
    for expense in plan_expenses(client, plan_id):
        db.session.execute(db.text("DELETE FROM expenses WHERE id = :id"), {"id": expense["id"]})
    db.session.commit()
    with client.session_transaction() as sess:
        sess.pop("recurring_checked", None)
    assert len(plan_expenses(client, plan_id)) == 1
