"""Filtros de los listados de gastos e ingresos (`GET /api/expenses`, `GET /api/incomes`).

Los dos recursos tienen el mismo contrato, así que comparten esta función en vez de
repetir el parseo en cada ruta. Todos los filtros son opcionales y se combinan (AND).
"""

from datetime import date
from decimal import Decimal, InvalidOperation

from sqlalchemy import or_

from .auth import current_user_id
from .models import Category
from .schemas import ValidationError, parse_limit, parse_month

MAX_SEARCH = 100


def _parse_date(args, key, errors):
    value = args.get(key)
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        errors[key] = "Formato esperado: YYYY-MM-DD"
        return None


def _parse_amount(args, key, errors):
    value = args.get(key)
    if not value:
        return None
    try:
        amount = Decimal(value)
        if not amount.is_finite() or amount < 0:
            raise InvalidOperation
        return amount
    except InvalidOperation:
        errors[key] = "Debe ser un número mayor o igual a 0"
        return None


def _like_pattern(text):
    """`%texto%` con los comodines de LIKE escapados: buscar "50%" o "a_b" es literal."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def filtered_transactions(model, args):
    """Query de `model` (Expense o Income) del usuario actual, con los filtros de `args`:

    - `month=YYYY-MM`, `category_id=N`, `limit=N` (los de siempre), `account_id=N`
    - `q=texto`: busca en la descripción y en el nombre de la categoría, sin distinguir
      mayúsculas (no ignora tildes: "panaderia" no encuentra "Panadería")
    - `date_from`/`date_to=YYYY-MM-DD`: rango de fechas, ambos extremos incluidos
    - `min_amount`/`max_amount`: rango de montos en la moneda principal (`base_amount`,
      lo mismo que se suma en los totales), ambos extremos incluidos

    Valida todo antes de armar la query y junta los errores (400 con todos a la vez).
    Ordena de más reciente a más antiguo.
    """
    errors = {}
    query = model.query.filter_by(user_id=current_user_id())

    if month := args.get("month"):
        start, end = parse_month(month)
        query = query.filter(model.date >= start, model.date < end)

    if category_id := args.get("category_id", type=int):
        query = query.filter(model.category_id == category_id)

    if account_id := args.get("account_id", type=int):
        query = query.filter(model.account_id == account_id)

    q = (args.get("q") or "").strip()
    if len(q) > MAX_SEARCH:
        errors["q"] = f"Máximo {MAX_SEARCH} caracteres"

    date_from = _parse_date(args, "date_from", errors)
    date_to = _parse_date(args, "date_to", errors)
    if date_from and date_to and date_from > date_to:
        errors["date_to"] = "No puede ser anterior a la fecha desde"

    min_amount = _parse_amount(args, "min_amount", errors)
    max_amount = _parse_amount(args, "max_amount", errors)
    if min_amount is not None and max_amount is not None and min_amount > max_amount:
        errors["max_amount"] = "No puede ser menor que el monto mínimo"

    limit = parse_limit(args.get("limit"))

    if errors:
        raise ValidationError(errors)

    if q:
        pattern = _like_pattern(q)
        query = query.outerjoin(Category, model.category_id == Category.id).filter(
            or_(
                model.description.ilike(pattern, escape="\\"),
                Category.name.ilike(pattern, escape="\\"),
            )
        )
    if date_from:
        query = query.filter(model.date >= date_from)
    if date_to:
        query = query.filter(model.date <= date_to)
    if min_amount is not None:
        query = query.filter(model.base_amount >= min_amount)
    if max_amount is not None:
        query = query.filter(model.base_amount <= max_amount)

    query = query.order_by(model.date.desc(), model.id.desc())
    if limit:
        query = query.limit(limit)
    return query
