"""Enlaces por correo: verificar el email y recuperar la contraseña.

Los enlaces llevan un token firmado con SECRET_KEY, sin tabla en la base. Dentro va la huella
de la contraseña (la misma idea que en la cookie de sesión, ver auth.py), así que un enlace
deja de valer en cuanto la contraseña cambia: el de recuperar sirve una sola vez, y el de
verificar solo confirma el alta que lo pidió.
"""

import hmac
from datetime import datetime, timedelta, timezone

from flask import current_app
from itsdangerous import BadData, URLSafeTimedSerializer

from . import db
from .accounts import seed_account
from .auth import password_fingerprint
from .mail import send_mail
from .models import Account, Category, Expense, Income, User
from .seed import seed_categories

VERIFY = "verificar-email"
RESET = "recuperar-clave"
MAX_AGE = {VERIFY: 24 * 3600, RESET: 30 * 60}  # segundos

# Las altas que nadie confirmó se borran pasado este plazo (no tienen ningún dato)
UNVERIFIED_TTL = timedelta(days=7)


def _serializer(purpose):
    # El `salt` separa los usos: un token de verificar no sirve para cambiar la contraseña
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt=purpose)


def make_token(user, purpose):
    return _serializer(purpose).dumps([user.id, password_fingerprint(user)])


def user_from_token(token, purpose):
    """Usuario del token si es válido, no venció y la contraseña no cambió; None si no."""
    if not isinstance(token, str):
        return None
    try:
        user_id, fingerprint = _serializer(purpose).loads(token, max_age=MAX_AGE[purpose])
    except BadData:
        return None
    user = db.session.get(User, user_id)
    if user is None or not hmac.compare_digest(fingerprint, password_fingerprint(user)):
        return None
    return user


def _link(path, token):
    # APP_URL y no la cabecera Host, que la elige quien hace la petición: con ella se podría
    # mandar a la víctima un enlace a otro sitio. El token va tras "#", que el navegador no
    # envía al servidor: no queda en logs ni en la cabecera Referer.
    return f"{current_app.config['APP_URL']}{path}#token={token}"


def send_verification(user):
    send_mail(
        user.email,
        "Confirma tu correo · Gestor de gastos",
        "Hola:\n\n"
        "Para activar tu cuenta en Gestor de gastos, abre este enlace y confirma tu correo:\n\n"
        f"{_link('/verify-email', make_token(user, VERIFY))}\n\n"
        "Vence en 24 horas. Si no creaste esta cuenta, no abras el enlace e ignora este correo.\n",
    )


def send_already_registered(user):
    send_mail(
        user.email,
        "Ya tienes una cuenta · Gestor de gastos",
        "Hola:\n\n"
        "Alguien intentó crear una cuenta en Gestor de gastos con este correo, pero ya tienes "
        "una. Puedes entrar aquí:\n\n"
        f"{current_app.config['APP_URL']}/login\n\n"
        "Si no recuerdas la contraseña, ahí mismo puedes crear una nueva. Si no fuiste tú, "
        "ignora este correo: tu cuenta no cambió.\n",
    )


def send_reset(user):
    send_mail(
        user.email,
        "Crea una contraseña nueva · Gestor de gastos",
        "Hola:\n\n"
        "Para crear una contraseña nueva en Gestor de gastos, abre este enlace:\n\n"
        f"{_link('/reset-password', make_token(user, RESET))}\n\n"
        "Vence en 30 minutos y sirve una sola vez. Si no lo pediste, ignora este correo: tu "
        "contraseña no cambió.\n",
    )


def activate(user):
    """Da por confirmado el email y prepara la cuenta (sin commit). Repetirlo no hace nada.

    Recién aquí se crean las categorías y la cuenta, y la primera persona reclama los datos
    sin dueño: un alta sin confirmar no recibe ni guarda nada.
    """
    if user.email_verified:
        return
    is_first_user = (
        User.query.filter(User.email_verified.is_(True), User.id != user.id).first() is None
    )
    user.email_verified = True
    if is_first_user:
        # Los datos anteriores a las cuentas pasan a ser de la primera persona registrada
        for model in (Account, Category, Expense, Income):
            model.query.filter(model.user_id.is_(None)).update({"user_id": user.id})
    seed_categories(user.id)
    seed_account(user.id)


def delete_stale_signups(now=None):
    """Borra las altas sin confirmar vencidas (sin commit). Limpieza perezosa, como la de
    las demos: ocurre cuando alguien se registra."""
    cutoff = (now or datetime.now(timezone.utc)) - UNVERIFIED_TTL
    User.query.filter(User.email_verified.is_(False), User.created_at < cutoff).delete()
