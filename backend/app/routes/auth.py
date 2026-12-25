import re
import time

from flask import Blueprint, current_app, g, jsonify, make_response, request, session
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from .. import client_ip, db, limiter
from ..auth import require_login, session_user, start_session
from ..demo import create_demo_user, delete_expired_demos
from ..devices import known_device, remember_device
from ..models import User
from ..schemas import ValidationError, password_error
from ..user_data import delete_users
from ..verification import (
    RESET,
    VERIFY,
    activate,
    delete_stale_signups,
    send_already_registered,
    send_reset,
    send_verification,
    user_from_token,
)

bp = Blueprint("auth", __name__)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Hash de relleno: comprobarlo cuando el email no existe iguala el tiempo de respuesta
_DUMMY_HASH = generate_password_hash("relleno-para-igualar-tiempos")


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _credentials(data):
    if not isinstance(data, dict):
        data = {}
    # Sin caracteres que la base no acepta: harían fallar la consulta y el límite de intentos
    email = str(data.get("email") or "").encode(errors="ignore").decode().replace("\0", "")
    email = email.strip().lower()
    password = data.get("password")
    return email, password if isinstance(password, str) else ""


def _account_key():
    """Clave del límite de intentos: la cuenta a la que se intenta entrar.

    No se usa la IP porque el backend solo ve la del proxy de Next (que no añade
    X-Forwarded-For): todos los usuarios compartirían contador y se podría bloquear
    el acceso a todos. Sin email en la petición se cae a la IP.
    """
    email, _ = _credentials(request.get_json(silent=True))
    return f"cuenta:{email}" if email else client_ip()


def _login_key():
    """Contador de intentos del login: cuenta + navegador si ya entró antes (app/devices.py);
    si no, cuenta + IP donde se conoce. Así fallar a propósito con el email de otra persona no
    le bloquea la entrada."""
    email, _ = _credentials(request.get_json(silent=True))
    if device := known_device(email):
        return f"cuenta:{email}:dispositivo:{device}"
    key = _account_key()
    return f"{key}:ip:{client_ip()}" if current_app.config["ON_VERCEL"] else key


def _is_known_device():
    email, _ = _credentials(request.get_json(silent=True))
    return known_device(email) is not None


# Tope de correos entre todos, por tipo. Van aparte para que agotar los de registro no deje a
# nadie sin recuperar su contraseña. Sumados quedan bajo los 500 por día que permite Gmail.
MAIL_TOTALS = {"registro": "60 per hour;300 per day", "recuperar": "40 per hour;150 per day"}


def _limit_mail(kind):
    """Límites de los endpoints que mandan correos: por destinatario (que nadie le llene la
    casilla a otro), por IP donde se conoce (Vercel) y en total (la cuota del proveedor).
    Solo cuentan los pedidos aceptados: equivocarse en el formulario no gasta intentos. El
    total, además, solo cuenta los correos que de verdad salieron: pedir muchos para emails sin
    cuenta no lo agota. Pero al agotarse rechaza a todos, así no revela quién tiene cuenta."""

    def accepted(response):
        return response.status_code == 202

    def decorate(view):
        view = limiter.shared_limit(
            "5 per hour;10 per day",
            scope=f"correos-{kind}-cuenta",
            key_func=_account_key,
            deduct_when=accepted,
        )(view)
        view = limiter.shared_limit(
            "10 per hour;30 per day",
            scope=f"correos-{kind}-ip",
            exempt_when=lambda: not current_app.config["ON_VERCEL"],
            deduct_when=accepted,
        )(view)
        return limiter.shared_limit(
            lambda: MAIL_TOTALS[kind],
            scope=f"correos-{kind}-total",
            key_func=lambda: "todos",
            deduct_when=lambda _response: request.environ.get("gestor.mail_sent", False),
        )(view)

    return decorate


# Cuando el correo se manda antes de responder (Vercel), todas las respuestas tardan al menos
# esto: si no, la demora delataría a qué emails se les mandó algo.
MIN_SYNC_MAIL_SECONDS = 2.5


def _accepted(started, sent=False):
    """La misma respuesta haya o no haya habido correo: no revela qué emails tienen cuenta.
    `sent` solo le avisa al límite total de correos (ver _limit_mail)."""
    request.environ["gestor.mail_sent"] = sent
    config = current_app.config
    if config["SMTP_HOST"] and not config["MAIL_ASYNC"]:
        time.sleep(max(0, started + MIN_SYNC_MAIL_SECONDS - time.monotonic()))
    return jsonify(verification_pending=True), 202


@bp.post("/auth/register")
@limiter.limit("20 per minute")  # contador compartido: solo frena inundaciones de altas
@_limit_mail("registro")
def register():
    """Crea una cuenta. Con EMAIL_VERIFICATION no abre la sesión: manda el enlace para
    confirmar el correo y responde siempre lo mismo (202)."""
    started = time.monotonic()
    config = current_app.config
    if config["DEMO_MODE"]:
        # En la demo pública solo se entra con usuarios temporales: así nadie carga datos
        # reales en un servidor de muestra
        return jsonify(errors={"auth": "Esta es una demo: el registro está cerrado"}), 403
    if config["REGISTRATION"] == "closed":
        return jsonify(errors={"auth": "El registro está cerrado"}), 403

    data = request.get_json(silent=True)
    if isinstance(data, dict) and data.get("referencia"):
        # Campo trampa: está oculto en el formulario, solo lo completa un programa. Se responde
        # como siempre para que no se note
        return _accepted(started)
    email, password = _credentials(data)

    errors = {}
    if not EMAIL_RE.match(email) or len(email) > 254:
        errors["email"] = "Introduce un email válido"
    if message := password_error(password, email):
        errors["password"] = message
    if errors:
        raise ValidationError(errors)

    verify = config["EMAIL_VERIFICATION"]
    # Antes de mirar si existe: calcular el hash tarda, y se notaría cuándo no se hizo
    password_hash = generate_password_hash(password)
    if config["REGISTRATION"] == "invite" and email not in config["INVITED_EMAILS"]:
        if verify:
            return _accepted(started)
        return jsonify(errors={"auth": "El registro es solo por invitación"}), 403

    delete_stale_signups()
    user = User.query.filter_by(email=email).first()
    if user is not None:
        if not verify:
            return jsonify(errors={"email": "Ya existe una cuenta con ese email"}), 409
        if user.email_verified:
            send_already_registered(user)
            return _accepted(started, sent=True)
        # Alta sin confirmar: vale la contraseña nueva y los enlaces anteriores dejan de servir
        user.password_hash = password_hash
    else:
        user = User(email=email, password_hash=password_hash)
        db.session.add(user)
    try:
        db.session.flush()
        if not verify:
            activate(user)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        if verify:  # dos altas a la vez: la otra ya mandó su correo
            return _accepted(started)
        return jsonify(errors={"email": "Ya existe una cuenta con ese email"}), 409

    if verify:
        send_verification(user)
        return _accepted(started, sent=True)
    start_session(user)
    return jsonify(user.to_dict()), 201


@bp.post("/auth/resend-verification")
@limiter.limit("20 per minute")
@_limit_mail("registro")
def resend_verification():
    started = time.monotonic()
    email, _ = _credentials(request.get_json(silent=True))
    user = User.query.filter_by(email=email).first()
    sent = user is not None and not user.email_verified
    if sent:
        send_verification(user)
    return _accepted(started, sent)


@bp.post("/auth/verify-email")
@limiter.limit("60 per minute")
def verify_email():
    """Confirma el correo. No abre la sesión: quien confirma tiene que saber la contraseña,
    por si el alta la hizo otra persona con su email."""
    data = request.get_json(silent=True) or {}
    user = user_from_token(data.get("token"), VERIFY)
    if user is None:
        return jsonify(errors={"token": "El enlace no es válido o ya venció"}), 400
    activate(user)
    db.session.commit()
    return "", 204


@bp.post("/auth/forgot-password")
@limiter.limit("20 per minute")
@_limit_mail("recuperar")
def forgot_password():
    started = time.monotonic()
    email, _ = _credentials(request.get_json(silent=True))
    user = User.query.filter_by(email=email).first()
    sent = user is not None and not user.is_demo
    if sent:
        send_reset(user)
    return _accepted(started, sent)


@bp.post("/auth/reset-password")
@limiter.limit("60 per minute")
def reset_password():
    data = request.get_json(silent=True) or {}
    user = user_from_token(data.get("token"), RESET)
    if user is None:
        return jsonify(errors={"token": "El enlace no es válido o ya venció"}), 400
    password = data.get("password")
    if message := password_error(password, user.email):
        raise ValidationError({"password": message})
    # Cambiar el hash invalida este enlace y todas las sesiones abiertas (ver auth.py)
    user.password_hash = generate_password_hash(password)
    activate(user)  # abrir el enlace también demuestra que el correo es suyo
    db.session.commit()
    # Aunque alguien esté gastando los intentos de su cuenta, desde aquí puede entrar
    return remember_device(make_response("", 204), user.email)


@bp.post("/auth/demo")
@limiter.limit("10 per minute")  # contador compartido (todos llegan por el proxy de Next)
def demo():
    """Crea un usuario demo con datos de ejemplo y le abre la sesión (ver app/demo.py)."""
    config = current_app.config
    if not config["DEMO_MODE"]:
        return jsonify(errors={"not_found": "No encontrado"}), 404

    # Limpieza perezosa, sin tareas programadas: cada demo nueva se lleva las vencidas
    delete_expired_demos(config["DEMO_TTL_HOURS"])
    if User.query.filter_by(is_demo=True).count() >= config["DEMO_MAX_USERS"]:
        return (
            jsonify(errors={"demo": "La demo está llena en este momento, prueba en un rato"}),
            503,
        )

    user = create_demo_user()
    start_session(user)
    return jsonify(user.to_dict()), 201


@bp.post("/auth/login")
@limiter.limit("10 per minute", key_func=_login_key)  # fuerza bruta contra una cuenta
# ...repartida entre muchas IP (los navegadores conocidos no cuentan ni se frenan aquí)
@limiter.limit("30 per minute", key_func=_account_key, exempt_when=_is_known_device)
# Probar una clave en muchas cuentas. Por IP en Vercel; en Docker es un contador compartido
@limiter.limit(lambda: "30 per minute" if current_app.config["ON_VERCEL"] else "200 per minute")
def login():
    email, password = _credentials(request.get_json(silent=True))
    user = User.query.filter_by(email=email).first()
    valid = check_password_hash(user.password_hash if user else _DUMMY_HASH, password)
    if not user or not valid:
        return jsonify(errors={"auth": "Email o contraseña incorrectos"}), 401
    if not user.email_verified:
        if current_app.config["EMAIL_VERIFICATION"]:
            # Solo se llega aquí con la contraseña correcta: no revela nada a otros
            return jsonify(errors={"unverified": "Confirma tu correo para entrar"}), 403
        activate(user)  # se registró cuando se pedía confirmar y ya no se pide
        db.session.commit()
    start_session(user)
    return remember_device(jsonify(user.to_dict()), user.email)


@bp.post("/auth/logout")
def logout():
    # Borrar la cookie no basta: es una sesión firmada sin tabla en el servidor, así que una
    # copia (robada, o en otro dispositivo) seguiría valiendo. Subir la versión las invalida
    # todas: cerrar sesión cierra la sesión en todos los dispositivos.
    if (user := session_user()) is not None:
        if user.is_demo:
            # Nadie puede volver a entrar a un usuario demo: se borra con sus datos
            delete_users([user.id])
        else:
            user.session_version += 1
        db.session.commit()
    session.clear()
    return "", 204


@bp.get("/auth/me")
def me():
    if (denied := require_login()) is not None:
        return denied
    return jsonify(g.user.to_dict())
