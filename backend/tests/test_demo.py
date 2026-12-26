"""Modo demo: usuarios temporales con datos de ejemplo (app/demo.py, POST /api/auth/demo)."""

from datetime import date, datetime, timedelta, timezone

import pytest

from app import create_app, db
from app.demo import delete_expired_demos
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
    User,
)
from helpers import TEST_DB_URL, login, new_expense, register

USER_TABLES = (
    Account,
    Category,
    Expense,
    Income,
    InstallmentPlan,
    RecurringTransaction,
    SavingsGoal,
    Transfer,
)


@pytest.fixture
def demo_app(app):
    app.config.update(DEMO_MODE=True, REGISTRATION="closed")
    return app


def start_demo(app):
    c = app.test_client()
    resp = c.post("/api/auth/demo")
    assert resp.status_code == 201, resp.json
    return c, resp.json


def rows_of(user_id):
    """Cantidad de filas de cada tabla que pertenecen al usuario."""
    counts = {m.__tablename__: m.query.filter_by(user_id=user_id).count() for m in USER_TABLES}
    goal_ids = db.session.query(SavingsGoal.id).filter_by(user_id=user_id)
    counts["goal_contributions"] = GoalContribution.query.filter(
        GoalContribution.goal_id.in_(goal_ids)
    ).count()
    return counts


def age(user_id, hours):
    user = db.session.get(User, user_id)
    user.created_at = datetime.now(timezone.utc) - timedelta(hours=hours)
    db.session.commit()


def test_sin_modo_demo_no_hay_endpoint(app):
    assert app.test_client().get("/api/config").json == {"demo": False, "registration": "open", "contact": None, "owner": None}
    assert app.test_client().post("/api/auth/demo").status_code == 404
    assert User.query.count() == 0


def test_config_avisa_el_modo_demo(demo_app):
    assert demo_app.test_client().get("/api/config").json == {"demo": True, "registration": "closed", "contact": None, "owner": None}


def test_la_demo_crea_un_usuario_con_datos_y_abre_sesion(demo_app):
    c, user = start_demo(demo_app)
    assert user["is_demo"] is True
    assert user["email"].endswith("@demo.invalid")
    assert c.get("/api/auth/me").json["id"] == user["id"]

    expenses = c.get("/api/expenses").json
    assert len(expenses) > 100
    # Seis meses de datos: el más viejo es de hace 5 meses
    oldest = min(date.fromisoformat(e["date"]) for e in expenses)
    assert (date.today().year * 12 + date.today().month) - (oldest.year * 12 + oldest.month) == 5
    assert c.get("/api/incomes").json

    budgets = [x for x in c.get("/api/categories?kind=expense").json if x["budget"]]
    assert len(budgets) == 4
    assert len(c.get("/api/accounts").json) == 4
    assert len(c.get("/api/recurring").json) == 4
    plans = c.get("/api/installments").json
    assert len(plans) == 1 and plans[0]["pending"] == 4  # mes pasado y este, de 6
    goals = {g["name"]: g for g in c.get("/api/goals").json}
    assert goals["Vacaciones"]["saved"] == "650.00"

    month = date.today().strftime("%Y-%m")
    summary = c.get(f"/api/summary?month={month}").json
    assert float(summary["total"]) > 0 and float(summary["income_total"]) > 0


def test_cada_visitante_tiene_su_propia_demo(demo_app):
    a, user_a = start_demo(demo_app)
    b, user_b = start_demo(demo_app)
    assert user_a["id"] != user_b["id"]
    expense = a.get("/api/expenses").json[0]
    assert b.delete(f"/api/expenses/{expense['id']}").status_code == 404
    assert len(a.get("/api/expenses").json) == len(b.get("/api/expenses").json)


def test_en_modo_demo_el_registro_esta_cerrado(demo_app):
    resp = register(demo_app.test_client(), "ana@example.com")
    assert resp.status_code == 403
    assert User.query.count() == 0


def test_la_demo_puede_convivir_con_cuentas_reales(demo_app):
    demo_app.config["REGISTRATION"] = "open"
    config = demo_app.test_client().get("/api/config").json
    assert (config["demo"], config["registration"]) == (True, "open")
    _, demo_user = start_demo(demo_app)
    real = demo_app.test_client()
    assert register(real, "ana@example.com").status_code == 201
    assert new_expense(real).status_code == 201
    me = real.get("/api/auth/me").json
    assert me["is_demo"] is False
    age(me["id"], 24 * 365)
    age(demo_user["id"], 25)

    # La limpieza se lleva la demo vencida y no toca la cuenta real, por vieja que sea
    start_demo(demo_app)
    assert db.session.get(User, demo_user["id"]) is None
    assert len(real.get("/api/expenses").json) == 1
    # Cerrar sesión en una cuenta real no la borra
    real.post("/api/auth/logout")
    assert login(real, "ana@example.com").status_code == 200


@pytest.mark.parametrize("registration, expected", [(None, "closed"), ("open", "open")])
def test_registro_por_defecto_en_modo_demo(monkeypatch, registration, expected):
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("REGISTRATION", raising=False)
    if registration:
        monkeypatch.setenv("REGISTRATION", registration)
    app = create_app({"SECRET_KEY": "x", "SQLALCHEMY_DATABASE_URI": "sqlite://"})
    assert app.config["REGISTRATION"] == expected


def test_demo_con_registro_en_vercel_necesita_correo(monkeypatch):
    for name in ("SMTP_HOST", "EMAIL_VERIFICATION"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("REGISTRATION", "open")
    monkeypatch.setenv("APP_URL", "https://gastos.example")
    with pytest.raises(RuntimeError, match="SMTP_HOST"):
        create_app({"SECRET_KEY": "x", "SQLALCHEMY_DATABASE_URI": "postgresql+psycopg://u:p@h/d"})


def test_en_vercel_una_ip_no_ocupa_todas_las_demos():
    app = create_app(
        {
            "SQLALCHEMY_DATABASE_URI": TEST_DB_URL,
            "TESTING": True,
            "SECRET_KEY": "clave-de-tests",
            "RATELIMIT_ENABLED": True,
            "DEMO_MODE": True,
            "ON_VERCEL": True,
        }
    )
    with app.app_context():
        db.create_all()

        def start(ip):
            headers = {"X-Vercel-Forwarded-For": ip}
            return app.test_client().post("/api/auth/demo", headers=headers).status_code

        assert [start("203.0.113.1") for _ in range(6)] == [201] * 5 + [429]
        assert start("203.0.113.2") == 201


def test_cerrar_sesion_borra_el_usuario_demo_y_sus_datos(demo_app):
    other, _ = start_demo(demo_app)
    c, user = start_demo(demo_app)
    assert any(rows_of(user["id"]).values())

    assert c.post("/api/auth/logout").status_code == 204
    assert db.session.get(User, user["id"]) is None
    assert not any(rows_of(user["id"]).values())
    assert c.get("/api/auth/me").status_code == 401
    # La otra demo sigue intacta
    assert other.get("/api/expenses").json


def test_una_demo_nueva_borra_las_vencidas(demo_app):
    _, old = start_demo(demo_app)
    _, recent = start_demo(demo_app)
    age(old["id"], 25)
    age(recent["id"], 23)

    start_demo(demo_app)
    assert db.session.get(User, old["id"]) is None
    assert not any(rows_of(old["id"]).values())
    assert db.session.get(User, recent["id"]) is not None


def test_la_limpieza_nunca_borra_usuarios_normales(app, client):
    me = client.get("/api/auth/me").json
    age(me["id"], 24 * 365)
    assert delete_expired_demos(24) == 0
    assert db.session.get(User, me["id"]) is not None


def test_comando_limpiar_demos(demo_app):
    _, old = start_demo(demo_app)
    age(old["id"], 30)
    result = demo_app.test_cli_runner().invoke(args=["limpiar-demos"])
    assert "Usuarios demo borrados: 1" in result.output
    assert User.query.count() == 0


def test_tope_de_demos_simultaneas(demo_app):
    demo_app.config["DEMO_MAX_USERS"] = 2
    start_demo(demo_app)
    start_demo(demo_app)
    resp = demo_app.test_client().post("/api/auth/demo")
    assert resp.status_code == 503
    assert User.query.count() == 2


def test_el_usuario_demo_no_puede_entrar_con_contrasena(demo_app):
    _, user = start_demo(demo_app)
    resp = demo_app.test_client().post(
        "/api/auth/login", json={"email": user["email"], "password": ""}
    )
    assert resp.status_code == 401
