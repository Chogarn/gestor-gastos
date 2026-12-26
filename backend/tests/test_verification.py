"""Verificación del correo, registro por invitación y recuperación de la contraseña."""

import re
import smtplib
from datetime import date, datetime, timedelta, timezone

import pytest
from helpers import PASSWORD, TEST_DB_URL, login, register
from itsdangerous import TimestampSigner

from app import create_app, db
from app.mail import _deliver
from app.models import Account, Category, Expense, User
from app.routes.auth import MAIL_TOTALS
from app.verification import RESET, VERIFY, make_token

NEW_PASSWORD = "otra-clave-segura-2"
BASE = {
    "SQLALCHEMY_DATABASE_URI": TEST_DB_URL,
    "TESTING": True,
    "SECRET_KEY": "clave-de-tests",
    "RATELIMIT_ENABLED": False,
    "EXCHANGE_RATES_ONLINE": False,
    "EMAIL_VERIFICATION": True,
    "APP_URL": "https://gastos.example",
}


@pytest.fixture
def make_app():
    contexts = []

    def make(**config):
        app = create_app({**BASE, **config})
        context = app.app_context()
        context.push()
        contexts.append(context)
        db.create_all()
        return app

    yield make
    for context in reversed(contexts):
        db.session.remove()
        db.drop_all()
        context.pop()


@pytest.fixture
def vapp(make_app):
    return make_app()


def outbox(app):
    return app.extensions.get("outbox", [])


def token_from(message):
    return re.search(r"#token=(\S+)", message.get_content()).group(1)


def verify(client, token):
    return client.post("/api/auth/verify-email", json={"token": token})


def forgot(client, email):
    return client.post("/api/auth/forgot-password", json={"email": email})


def resend(client, email):
    return client.post("/api/auth/resend-verification", json={"email": email})


def reset(client, token, password=NEW_PASSWORD):
    return client.post("/api/auth/reset-password", json={"token": token, "password": password})


def test_register_pide_confirmar_antes_de_entrar(vapp):
    client = vapp.test_client()
    response = register(client, "Ana@example.com")
    assert response.status_code == 202
    assert response.json == {"verification_pending": True}
    assert client.get("/api/auth/me").status_code == 401
    assert Category.query.count() == Account.query.count() == 0  # todavía no recibe nada

    denied = login(client, "ana@example.com")
    assert denied.status_code == 403
    assert "unverified" in denied.json["errors"]
    # Con la contraseña mal no se revela que la cuenta existe
    assert login(client, "ana@example.com", "otra-cosa-larga").status_code == 401

    [message] = outbox(vapp)
    assert message["To"] == "ana@example.com"
    assert "https://gastos.example/verify-email#token=" in message.get_content()

    token = token_from(message)
    assert verify(client, token).status_code == 204
    assert client.get("/api/auth/me").status_code == 401  # confirmar no abre la sesión
    assert login(client, "ana@example.com").status_code == 200
    assert len(client.get("/api/accounts").json) == 1
    categories = len(client.get("/api/categories").json)
    assert categories == 9

    # Abrir el enlace otra vez no molesta ni duplica nada
    assert verify(client, token).status_code == 204
    assert len(client.get("/api/categories").json) == categories


def test_el_enlace_no_usa_la_cabecera_host(vapp):
    vapp.test_client().post(
        "/api/auth/register",
        json={"email": "ana@example.com", "password": PASSWORD},
        headers={"Host": "sitio-malo.example"},
    )
    assert "sitio-malo" not in outbox(vapp)[0].get_content()


@pytest.mark.parametrize("token", [None, "", "cualquiera", 123, ["a"]])
def test_tokens_invalidos(vapp, token):
    client = vapp.test_client()
    assert verify(client, token).status_code == 400
    assert reset(client, token).status_code == 400


def test_registrar_un_correo_existente_responde_igual_y_avisa(vapp):
    client = vapp.test_client()
    first = register(client, "ana@example.com")
    verify(client, token_from(outbox(vapp)[0]))
    again = register(client, "ana@example.com", NEW_PASSWORD)
    assert (again.status_code, again.json) == (first.status_code, first.json)
    assert "Ya tienes una cuenta" in outbox(vapp)[1]["Subject"]
    assert "token" not in outbox(vapp)[1].get_content()
    # La contraseña no cambió
    assert login(client, "ana@example.com", NEW_PASSWORD).status_code == 401
    assert login(client, "ana@example.com").status_code == 200


def test_repetir_el_alta_sin_confirmar_invalida_el_enlace_anterior(vapp):
    client = vapp.test_client()
    register(client, "ana@example.com")
    register(client, "ana@example.com", NEW_PASSWORD)
    old, new = (token_from(m) for m in outbox(vapp))
    assert User.query.count() == 1
    assert verify(client, old).status_code == 400
    assert verify(client, new).status_code == 204
    assert login(client, "ana@example.com", NEW_PASSWORD).status_code == 200


def test_reenviar_solo_a_quien_falta_confirmar(vapp):
    client = vapp.test_client()
    register(client, "ana@example.com")

    def resend(email):
        return client.post("/api/auth/resend-verification", json={"email": email})

    answers = [resend("ana@example.com"), resend("nadie@example.com")]
    assert answers[0].json == answers[1].json
    assert {a.status_code for a in answers} == {202}
    assert len(outbox(vapp)) == 2
    verify(client, token_from(outbox(vapp)[1]))
    resend("ana@example.com")
    assert len(outbox(vapp)) == 2


@pytest.mark.parametrize("purpose,seconds", [(VERIFY, 24 * 3600), (RESET, 30 * 60)])
def test_los_enlaces_vencen(vapp, monkeypatch, purpose, seconds):
    client = vapp.test_client()
    register(client, "ana@example.com")
    token = make_token(User.query.one(), purpose)
    use = verify if purpose == VERIFY else reset
    now = TimestampSigner("x").get_timestamp()
    monkeypatch.setattr(TimestampSigner, "get_timestamp", lambda self: now + seconds + 5)
    assert use(client, token).status_code == 400
    monkeypatch.setattr(TimestampSigner, "get_timestamp", lambda self: now + seconds - 5)
    assert use(client, token).status_code == 204


def test_un_enlace_no_sirve_para_lo_otro(vapp):
    client = vapp.test_client()
    register(client, "ana@example.com")
    user = User.query.one()
    assert reset(client, make_token(user, VERIFY)).status_code == 400
    assert verify(client, make_token(user, RESET)).status_code == 400


def test_registro_por_invitacion(make_app):
    app = make_app(REGISTRATION="invite", INVITED_EMAILS={"ana@example.com"})
    client = app.test_client()
    invited, other = register(client, "ANA@example.com"), register(client, "bea@example.com")
    assert (invited.status_code, invited.json) == (other.status_code, other.json)
    assert [m["To"] for m in outbox(app)] == ["ana@example.com"]
    assert [u.email for u in User.query] == ["ana@example.com"]


def test_registro_por_invitacion_sin_verificacion(make_app):
    app = make_app(
        REGISTRATION="invite", INVITED_EMAILS={"ana@example.com"}, EMAIL_VERIFICATION=False
    )
    client = app.test_client()
    assert register(client, "bea@example.com").status_code == 403
    assert register(client, "ana@example.com").status_code == 201


def test_registro_cerrado(make_app):
    app = make_app(REGISTRATION="closed")
    assert register(app.test_client(), "ana@example.com").status_code == 403
    assert app.test_client().get("/api/config").json["registration"] == "closed"
    assert User.query.count() == 0


def test_recuperar_la_contrasena(vapp):
    client, open_session = vapp.test_client(), vapp.test_client()
    register(client, "ana@example.com")
    verify(client, token_from(outbox(vapp)[0]))
    login(open_session, "ana@example.com")

    known, unknown = forgot(client, "ana@example.com"), forgot(client, "nadie@example.com")
    assert (known.status_code, known.json) == (unknown.status_code, unknown.json)
    assert len(outbox(vapp)) == 2
    token = token_from(outbox(vapp)[1])

    # Una contraseña inválida no gasta el enlace
    bad = reset(client, token, "corta")
    assert bad.status_code == 400 and "password" in bad.json["errors"]

    assert reset(client, token).status_code == 204
    assert open_session.get("/api/auth/me").status_code == 401  # cierra las demás sesiones
    assert login(client, "ana@example.com").status_code == 401
    assert login(client, "ana@example.com", NEW_PASSWORD).status_code == 200
    assert reset(client, token, "tercera-clave-3").status_code == 400  # un solo uso


def test_recuperar_tambien_confirma_el_correo(vapp):
    client = vapp.test_client()
    register(client, "ana@example.com")
    forgot(client, "ana@example.com")
    assert reset(client, token_from(outbox(vapp)[1])).status_code == 204
    assert login(client, "ana@example.com", NEW_PASSWORD).status_code == 200
    assert len(client.get("/api/accounts").json) == 1


def test_los_datos_sin_dueno_son_de_la_primera_persona_que_confirma(vapp):
    category = Category(name="Antigua", kind="expense")
    account = Account(name="Cuenta principal")
    db.session.add_all([category, account])
    db.session.flush()
    db.session.add(
        Expense(
            amount=10,
            description="Viejo",
            date=date(2026, 9, 1),
            category_id=category.id,
            account_id=account.id,
        )
    )
    db.session.commit()
    client = vapp.test_client()
    register(client, "sin-confirmar@example.com")
    register(client, "ana@example.com")
    verify(client, token_from(outbox(vapp)[1]))
    login(client, "ana@example.com")
    assert [e["description"] for e in client.get("/api/expenses").json] == ["Viejo"]


def test_las_altas_sin_confirmar_se_borran_a_los_7_dias(vapp):
    client = vapp.test_client()
    for email in ("vieja@example.com", "reciente@example.com", "confirmada@example.com"):
        register(client, email)
    verify(client, token_from(outbox(vapp)[2]))
    old = datetime.now(timezone.utc) - timedelta(days=8)
    for email in ("vieja@example.com", "confirmada@example.com"):
        User.query.filter_by(email=email).one().created_at = old
    db.session.commit()
    register(client, "nueva@example.com")
    assert {u.email for u in User.query} == {
        "reciente@example.com",
        "confirmada@example.com",
        "nueva@example.com",
    }


def test_limite_de_correos_por_destinatario(make_app):
    app = make_app(RATELIMIT_ENABLED=True)
    client = app.test_client()
    # Equivocarse en el formulario no gasta intentos
    for _ in range(6):
        assert register(client, "ana@example.com", "corta").status_code == 400
    assert register(client, "ana@example.com").status_code == 202
    # Registrarse y reenviar comparten el límite...
    statuses = [resend(client, "ana@example.com").status_code for _ in range(5)]
    assert statuses == [202] * 4 + [429]
    # ...pero recuperar la contraseña tiene el suyo
    statuses = [forgot(client, "ana@example.com").status_code for _ in range(6)]
    assert statuses == [202] * 5 + [429]
    assert forgot(client, "bea@example.com").status_code == 202


def test_agotar_los_correos_de_registro_no_impide_recuperar(make_app, monkeypatch):
    monkeypatch.setitem(MAIL_TOTALS, "registro", "3 per hour")
    monkeypatch.setitem(MAIL_TOTALS, "recuperar", "2 per hour")
    app = make_app(RATELIMIT_ENABLED=True)
    client = app.test_client()
    db.session.add(User(email="ana@example.com", password_hash="x", email_verified=True))
    db.session.commit()
    statuses = [register(client, f"u{i}@example.com").status_code for i in range(4)]
    assert statuses == [202] * 3 + [429]
    # Pedir para emails sin cuenta no manda nada ni gasta el cupo de todos
    for i in range(5):
        assert forgot(client, f"nadie{i}@example.com").status_code == 202
    assert [forgot(client, "ana@example.com").status_code for _ in range(2)] == [202, 202]
    assert len(outbox(app)) == 5
    # Agotado, rechaza a todos por igual: no revela quién tiene cuenta
    assert forgot(client, "ana@example.com").status_code == 429
    assert forgot(client, "nadie@example.com").status_code == 429


def test_campo_trampa_no_crea_cuenta_ni_manda_correo(vapp):
    client = vapp.test_client()
    body = {"email": "bot@example.com", "password": PASSWORD, "referencia": "http://spam"}
    response = client.post("/api/auth/register", json=body)
    assert (response.status_code, response.json) == (202, {"verification_pending": True})
    assert User.query.count() == 0 and outbox(vapp) == []


def test_si_se_deja_de_pedir_confirmacion_se_puede_entrar(vapp):
    client = vapp.test_client()
    register(client, "ana@example.com")
    vapp.config["EMAIL_VERIFICATION"] = False
    assert login(client, "ana@example.com").status_code == 200
    assert len(client.get("/api/accounts").json) == 1


class FakeSMTP:
    calls = []

    def __init__(self, host, port, **_kwargs):
        self.calls.append(("connect", host, port))

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        pass

    def starttls(self, context):
        self.calls.append("starttls")

    def login(self, user, _password):
        self.calls.append(("login", user))

    def send_message(self, _message):
        self.calls.append("send")


def test_smtp_cifra_antes_de_mandar_la_clave(vapp, monkeypatch):
    monkeypatch.setattr(FakeSMTP, "calls", [])
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    settings = {
        "SMTP_HOST": "smtp.example",
        "SMTP_PORT": 587,
        "SMTP_USER": "yo",
        "SMTP_PASSWORD": "x",
    }
    _deliver(settings, None, vapp.logger)
    assert FakeSMTP.calls == [
        ("connect", "smtp.example", 587),
        "starttls",
        ("login", "yo"),
        "send",
    ]


def test_un_fallo_de_smtp_no_rompe_la_peticion(vapp, monkeypatch):
    def fail(*_args, **_kwargs):
        raise OSError("sin red")

    monkeypatch.setattr(smtplib, "SMTP", fail)
    settings = {"SMTP_HOST": "x", "SMTP_PORT": 587, "SMTP_USER": "", "SMTP_PASSWORD": ""}
    _deliver(settings, None, vapp.logger)


@pytest.mark.parametrize(
    "config,missing",
    [
        ({"REGISTRATION": "abierto"}, "REGISTRATION"),
        ({"SESSION_COOKIE_SECURE": True}, "SMTP_HOST"),
    ],
)
def test_configuracion_incompleta_no_arranca(monkeypatch, config, missing):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    with pytest.raises(RuntimeError, match=missing):
        create_app({**BASE, **config})


def test_en_vercel_solo_con_invitacion_y_verificacion(monkeypatch):
    pytest.importorskip("psycopg")  # está en Docker y en Vercel, no en el entorno local
    for name in ("REGISTRATION", "EMAIL_VERIFICATION", "APP_URL", "INVITED_EMAILS"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("SECRET_KEY", "x")
    monkeypatch.setenv("SMTP_HOST", "smtp.example")
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@h/d")
    monkeypatch.setenv("VERCEL_PROJECT_PRODUCTION_URL", "gastos.vercel.app")
    app = create_app()
    assert app.config["REGISTRATION"] == "invite"
    assert app.config["INVITED_EMAILS"] == set()
    assert app.config["EMAIL_VERIFICATION"] is True
    assert app.config["APP_URL"] == "https://gastos.vercel.app"
    assert app.config["MAIL_ASYNC"] is False
