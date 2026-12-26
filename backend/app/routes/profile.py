import json
from datetime import date

from flask import Blueprint, Response, g, jsonify, make_response, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from .. import db, limiter
from ..auth import current_user_id, require_login, start_session
from ..devices import forget_device
from ..models import Account, Category, Expense, Income
from ..schemas import ValidationError, password_error, validate_profile
from ..user_data import delete_users, export_user_data

bp = Blueprint("profile", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _profile():
    user_id = current_user_id()
    return {
        **g.user.to_dict(),
        "stats": {
            "expenses": Expense.query.filter_by(user_id=user_id).count(),
            "incomes": Income.query.filter_by(user_id=user_id).count(),
            "categories": Category.query.filter_by(user_id=user_id).count(),
        },
    }


@bp.get("/profile")
def get_profile():
    return jsonify(_profile())


@bp.patch("/profile")
def update_profile():
    """Nombre, moneda principal y dólar para los pesos argentinos.

    Cambiar la moneda principal con todas las cuentas en la moneda anterior es solo un cambio
    de etiqueta (como antes de la multimoneda): las cuentas pasan a la nueva y los montos no
    se convierten. Con cuentas en monedas distintas es un 409: los equivalentes ya guardados
    están en la moneda anterior y habría que recalcularlos todos."""
    updates = validate_profile(request.get_json(silent=True))
    new_currency = updates.get("currency", g.user.currency)
    if new_currency != g.user.currency:
        accounts = Account.query.filter_by(user_id=current_user_id()).all()
        if any(a.currency != g.user.currency for a in accounts):
            return (
                jsonify(
                    errors={
                        "currency": "Tienes cuentas en otras monedas: no se puede cambiar la "
                        "moneda principal"
                    }
                ),
                409,
            )
        for account in accounts:
            account.currency = new_currency
    g.user.name = updates["name"]
    g.user.currency = new_currency
    if "dollar_rate" in updates:
        g.user.dollar_rate = updates["dollar_rate"]
    db.session.commit()
    return jsonify(_profile())


@bp.put("/profile/password")
@limiter.limit("10 per minute", key_func=lambda: f"perfil:{current_user_id()}")
def change_password():
    data = request.get_json(silent=True) or {}
    current, new = data.get("current_password"), data.get("new_password")

    errors = {}
    if not isinstance(current, str) or not check_password_hash(g.user.password_hash, current):
        # 400 y no 401: un 401 haría que la app creyera que la sesión caducó
        errors["current_password"] = "La contraseña actual no es correcta"
    elif message := password_error(new, g.user.email):
        errors["new_password"] = message
    elif new == current:
        errors["new_password"] = "Debe ser distinta de la actual"
    if errors:
        raise ValidationError(errors)

    g.user.password_hash = generate_password_hash(new)
    db.session.commit()
    # Las demás sesiones abiertas quedan invalidadas (cambia la huella de la contraseña);
    # esta se renueva para que quien la cambia siga dentro.
    start_session(g.user)
    return "", 204


@bp.get("/profile/export")
@limiter.limit("10 per minute", key_func=lambda: f"exportar:{current_user_id()}")
def export_data():
    """Descarga un JSON con todo lo que la app guarda del usuario."""
    body = json.dumps(export_user_data(g.user), ensure_ascii=False, indent=2)
    filename = f"gestor-gastos-{date.today().isoformat()}.json"
    return Response(
        body,
        mimetype="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@bp.post("/profile/delete")
@limiter.limit("10 per minute", key_func=lambda: f"perfil:{current_user_id()}")
def delete_account():
    """Borra la cuenta con todos sus datos, sin vuelta atrás. Pide la contraseña: una sesión
    olvidada abierta no alcanza para borrar todo. (POST y no DELETE: algunos proxies
    descartan el cuerpo de un DELETE.)"""
    data = request.get_json(silent=True) or {}
    password = data.get("password")
    if not isinstance(password, str) or not check_password_hash(g.user.password_hash, password):
        # 400 y no 401, como al cambiar la contraseña
        raise ValidationError({"password": "La contraseña no es correcta"})
    delete_users([g.user.id])
    db.session.commit()
    session.clear()  # las cookies de otros dispositivos dejan de valer: el usuario no existe
    return forget_device(make_response("", 204))
