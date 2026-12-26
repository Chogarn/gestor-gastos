"""Cookie de "dispositivo conocido", para que nadie pueda bloquearle el login a otro.

El límite de intentos es por cuenta: sin esto, fallar a propósito con un email ajeno dejaría
afuera a su dueño. Quien ya entró desde un navegador recibe esta cookie firmada y sus intentos
se cuentan aparte. No sirve para entrar (siempre hace falta la contraseña): solo elige el
contador, que tiene el mismo límite.
"""

import hashlib
import hmac
import secrets

from flask import current_app, request
from itsdangerous import BadData, URLSafeTimedSerializer

COOKIE = "dispositivo"
MAX_AGE = 180 * 24 * 3600  # segundos


def _serializer():
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="dispositivo")


def _owner(email):
    # La cookie va firmada pero no cifrada: que no se pueda leer de quién es
    secret = current_app.config["SECRET_KEY"].encode()
    return hmac.new(secret, b"dispositivo:" + email.encode(), hashlib.sha256).hexdigest()[:32]


def known_device(email):
    """Id de este navegador si ya entró antes con esa cuenta; None si no."""
    try:
        owner, device = _serializer().loads(request.cookies.get(COOKIE, ""), max_age=MAX_AGE)
    except (BadData, TypeError, ValueError):
        return None
    return device if hmac.compare_digest(str(owner), _owner(email)) else None


def remember_device(response, email):
    device = known_device(email) or secrets.token_hex(8)
    config = current_app.config
    response.set_cookie(
        COOKIE,
        _serializer().dumps([_owner(email), device]),
        max_age=MAX_AGE,
        path="/api/auth",
        httponly=True,
        secure=config["SESSION_COOKIE_SECURE"],
        samesite="Lax",
    )
    return response


def forget_device(response):
    response.delete_cookie(COOKIE, path="/api/auth")
    return response
