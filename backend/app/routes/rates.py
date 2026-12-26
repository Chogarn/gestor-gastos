"""`GET /api/rates`: la cotización que se usaría para un movimiento, para que el formulario
la muestre (y se pueda corregir) antes de guardar."""
from datetime import date

from flask import Blueprint, g, jsonify, request

from .. import db, limiter
from ..auth import current_user_id, require_login
from ..models import ACCOUNT_CURRENCIES
from ..rates import get_rate
from ..schemas import ValidationError

bp = Blueprint("rates", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


@bp.get("/rates")
# Cada fecha nueva es un pedido a una API ajena y una fila en la caché
@limiter.limit("60 per minute", key_func=lambda: f"cotizaciones:{current_user_id()}")
def rate():
    """`?from=USD&to=EUR&date=YYYY-MM-DD` (`to` y `date` opcionales: la moneda principal
    y hoy). Devuelve `rate` = cuánto vale 1 `from` en `to`, o null si no se pudo obtener
    (el formulario pide cargarla a mano)."""
    allowed = {g.user.currency, *ACCOUNT_CURRENCIES}
    errors = {}
    from_currency = (request.args.get("from") or "").upper()
    to_currency = (request.args.get("to") or g.user.currency).upper()
    if from_currency not in allowed:
        errors["from"] = "Moneda no disponible"
    if to_currency not in allowed:
        errors["to"] = "Moneda no disponible"
    try:
        day = date.fromisoformat(request.args.get("date") or date.today().isoformat())
    except ValueError:
        errors["date"] = "Formato esperado: YYYY-MM-DD"
    if errors:
        raise ValidationError(errors)

    value = get_rate(day, from_currency, to_currency, g.user.dollar_rate)
    db.session.commit()  # guarda la cotización si se pidió a la API
    return jsonify(
        {
            "from": from_currency,
            "to": to_currency,
            "date": day.isoformat(),
            "rate": str(value) if value is not None else None,
        }
    )
