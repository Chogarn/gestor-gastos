"""Metas de ahorro: con aportes propios o siguiendo el saldo de una cuenta."""
from datetime import date

from helpers import cat, new_income

from app import db
from app.models import SavingsGoal

TODAY = date.today().isoformat()


def create_goal(client, **overrides):
    body = {"name": "Vacaciones", "target_amount": "1000"}
    body.update(overrides)
    return client.post("/api/goals", json=body)


def contribute(client, goal_id, amount, **overrides):
    body = {"amount": amount, "date": TODAY}
    body.update(overrides)
    return client.post(f"/api/goals/{goal_id}/contributions", json=body)


def account_id(client, name="Ahorros"):
    response = client.post("/api/accounts", json={"name": name, "kind": "bank"})
    return response.json["id"]


def add_months(d, n):
    month = d.month - 1 + n
    return date(d.year + month // 12, month % 12 + 1, 1)


# --- Alta y validación -------------------------------------------------------------------


def test_create_goal(client):
    response = create_goal(client, target_date="2030-03-31")
    assert response.status_code == 201
    goal = response.json
    assert goal["name"] == "Vacaciones"
    assert goal["target_amount"] == "1000.00"
    assert goal["saved"] == "0.00"
    assert goal["remaining"] == "1000.00"
    assert goal["progress"] == 0
    assert goal["completed"] is False
    assert goal["account_id"] is None


def test_goal_validation(client):
    response = client.post(
        "/api/goals",
        json={"name": "", "target_amount": "-5", "target_date": "pronto", "account_id": "x"},
    )
    assert response.status_code == 400
    assert set(response.json["errors"]) == {"name", "target_amount", "target_date", "account_id"}


def test_goal_names_are_unique_per_user(client, other_client):
    create_goal(client)
    assert create_goal(client).status_code == 409
    assert create_goal(other_client).status_code == 201


def test_rename_to_existing_name_is_409(client):
    create_goal(client)
    other = create_goal(client, name="Auto").json
    response = client.put(
        f"/api/goals/{other['id']}", json={"name": "Vacaciones", "target_amount": "5"}
    )
    assert response.status_code == 409


# --- Aportes y retiros -------------------------------------------------------------------


def test_contributions_add_up_and_complete_the_goal(client):
    goal_id = create_goal(client).json["id"]
    response = contribute(client, goal_id, "250.50", note="Aguinaldo")
    assert response.status_code == 201
    assert response.json["saved"] == "250.50"
    assert response.json["progress"] == 25

    goal = contribute(client, goal_id, "749.50").json
    assert goal["saved"] == "1000.00"
    assert goal["remaining"] == "0.00"
    assert goal["progress"] == 100
    assert goal["completed"] is True

    rows = client.get(f"/api/goals/{goal_id}/contributions").json
    assert [r["amount"] for r in rows] == ["749.50", "250.50"]
    assert rows[1]["note"] == "Aguinaldo"


def test_progress_rounds_down(client):
    goal_id = create_goal(client, target_amount="100").json["id"]
    assert contribute(client, goal_id, "99.99").json["progress"] == 99


def test_withdrawal_cannot_exceed_saved(client):
    goal_id = create_goal(client).json["id"]
    contribute(client, goal_id, "100")
    assert contribute(client, goal_id, "-40").json["saved"] == "60.00"
    response = contribute(client, goal_id, "-61")
    assert response.status_code == 400
    assert response.json["errors"]["amount"] == "No puedes retirar más de lo ahorrado"


def test_contribution_validation(client):
    goal_id = create_goal(client).json["id"]
    response = contribute(client, goal_id, "0", date="ayer", note="x" * 201)
    assert response.status_code == 400
    assert set(response.json["errors"]) == {"amount", "date", "note"}


def test_delete_contribution(client):
    goal_id = create_goal(client).json["id"]
    contribute(client, goal_id, "100")
    second = client.get(f"/api/goals/{goal_id}/contributions").json[0]
    contribute(client, goal_id, "50")
    rows = client.get(f"/api/goals/{goal_id}/contributions").json
    target = next(r for r in rows if r["id"] == second["id"])

    response = client.delete(f"/api/goals/{goal_id}/contributions/{target['id']}")
    assert response.status_code == 200
    assert response.json["saved"] == "50.00"


def test_cannot_delete_contribution_that_leaves_goal_negative(client):
    goal_id = create_goal(client).json["id"]
    contribute(client, goal_id, "100")
    deposit = client.get(f"/api/goals/{goal_id}/contributions").json[0]
    contribute(client, goal_id, "-80")
    response = client.delete(f"/api/goals/{goal_id}/contributions/{deposit['id']}")
    assert response.status_code == 400
    assert "contribution" in response.json["errors"]


def test_contribution_of_another_goal_is_404(client):
    first = create_goal(client).json["id"]
    second = create_goal(client, name="Auto").json["id"]
    contribute(client, first, "10")
    contribution_id = client.get(f"/api/goals/{first}/contributions").json[0]["id"]
    response = client.delete(f"/api/goals/{second}/contributions/{contribution_id}")
    assert response.status_code == 404


def test_delete_goal_removes_its_contributions(client, app):
    goal_id = create_goal(client).json["id"]
    contribute(client, goal_id, "10")
    assert client.delete(f"/api/goals/{goal_id}").status_code == 204
    assert client.get("/api/goals").json == []
    assert client.get(f"/api/goals/{goal_id}/contributions").status_code == 404


def test_contributions_do_not_touch_balances_or_summary(client):
    goal_id = create_goal(client).json["id"]
    contribute(client, goal_id, "300")
    assert all(a["balance"] == "0.00" for a in client.get("/api/accounts").json)
    summary = client.get(f"/api/summary?month={TODAY[:7]}").json
    assert summary["total"] in ("0", "0.00")


# --- Meta vinculada a una cuenta ---------------------------------------------------------


def test_linked_goal_follows_account_balance(client):
    savings = account_id(client)
    goal = create_goal(client, account_id=savings).json
    assert goal["account"] == "Ahorros"
    new_income(client, amount="400", account_id=savings, date=TODAY)
    goal = client.get("/api/goals").json[0]
    assert goal["saved"] == "400.00"
    assert goal["progress"] == 40


def test_negative_account_balance_counts_as_zero_progress(client):
    card = account_id(client, "Visa")
    client.post("/api/accounts", json={"name": "x", "kind": "bank"})
    client.put(f"/api/accounts/{card}", json={"initial_balance": "-50"})
    goal = create_goal(client, account_id=card).json
    assert goal["saved"] == "-50.00"
    assert goal["progress"] == 0
    assert goal["remaining"] == "1000.00"


def test_linked_goal_rejects_contributions(client):
    goal_id = create_goal(client, account_id=account_id(client)).json["id"]
    response = contribute(client, goal_id, "10")
    assert response.status_code == 409


def test_cannot_link_goal_with_contributions(client):
    goal_id = create_goal(client).json["id"]
    contribute(client, goal_id, "10")
    response = client.put(
        f"/api/goals/{goal_id}",
        json={"name": "Vacaciones", "target_amount": "1000", "account_id": account_id(client)},
    )
    assert response.status_code == 409


def test_cannot_link_another_users_account(client, other_client):
    foreign = account_id(other_client)
    response = create_goal(client, account_id=foreign)
    assert response.status_code == 400
    assert "account_id" in response.json["errors"]


def test_account_linked_to_goal_cannot_be_deleted(client):
    savings = account_id(client)
    create_goal(client, account_id=savings)
    assert client.delete(f"/api/accounts/{savings}").status_code == 409


# --- Cuánto por mes, vencidas y orden ----------------------------------------------------


def test_monthly_needed(client, app):
    target = add_months(date.today(), 4)  # día 1 de dentro de 4 meses
    goal = create_goal(client, target_amount="1000", target_date=target.isoformat()).json
    assert goal["monthly_needed"] == "250.00"

    with app.app_context():
        saved = db.session.get(SavingsGoal, goal["id"])
        same_month = saved.to_dict(0, today=target.replace(day=1))
    assert same_month["monthly_needed"] == "1000.00"  # vence este mes: todo junto


def test_overdue_goal(client, app):
    goal = create_goal(client, target_date="2020-01-01").json
    assert goal["overdue"] is True
    assert goal["monthly_needed"] is None


def test_list_order(client):
    create_goal(client, name="Sin fecha")
    create_goal(client, name="Lejana", target_date="2031-01-01")
    create_goal(client, name="Cercana", target_date="2030-01-01")
    done = create_goal(client, name="Cumplida", target_amount="10").json["id"]
    contribute(client, done, "10")
    names = [g["name"] for g in client.get("/api/goals").json]
    assert names == ["Cercana", "Lejana", "Sin fecha", "Cumplida"]


def test_goals_are_per_user(client, other_client):
    goal_id = create_goal(client).json["id"]
    assert other_client.get("/api/goals").json == []
    assert other_client.get(f"/api/goals/{goal_id}/contributions").status_code == 404
    assert contribute(other_client, goal_id, "5").status_code == 404
    assert (
        other_client.put(f"/api/goals/{goal_id}", json={"name": "x", "target_amount": "1"}).status_code
        == 404
    )
    assert other_client.delete(f"/api/goals/{goal_id}").status_code == 404
