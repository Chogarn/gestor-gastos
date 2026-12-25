from datetime import date, timedelta

from flask import Blueprint, g, jsonify, request

from .. import db
from ..accounts import check_rate_available, resolve_account
from ..auth import current_user_id, get_owned_or_404, require_login
from ..installments import installment_amounts, installment_date
from ..models import (
    EXPENSE,
    KINDS,
    Category,
    Expense,
    Income,
    InstallmentPlan,
    RecurringTransaction,
)
from ..quotas import check_quota
from ..rates import movement_rate, to_base
from ..recurring import generate_for_template
from ..schedule import default_start, occurrences_between
from ..schemas import ValidationError, validate_recurring

# Horizonte de "Próximos vencimientos": por defecto 30 días, como mucho un año
UPCOMING_DEFAULT_DAYS = 30
UPCOMING_MAX_DAYS = 366

# Hasta cuánto atrás puede empezar una recurrente: se generan todas las repeticiones desde
# el inicio, así que sin tope un solo pedido podría crear cien mil movimientos
MAX_YEARS_BACK = 5

bp = Blueprint("recurring", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _check_category(category_id, kind):
    category = db.session.get(Category, category_id)
    if category is None or category.user_id != current_user_id() or category.kind != kind:
        raise ValidationError({"category_id": "La categoría no existe"})


def _check_start(start, previous=None):
    """`previous`: el inicio que ya tenía la plantilla, que siempre se puede conservar."""
    if start != previous and start < date.today() - timedelta(days=MAX_YEARS_BACK * 366):
        raise ValidationError(
            {"start_date": f"No puede ser de hace más de {MAX_YEARS_BACK} años"}
        )


def _check_end(fields):
    """`validate_recurring` ya compara fin e inicio cuando vienen los dos; esto cubre el
    inicio por defecto o el que ya tenía la plantilla."""
    if fields["end_date"] and fields["end_date"] < fields["start_date"]:
        raise ValidationError({"end_date": "No puede ser anterior a la fecha de inicio"})


@bp.get("/recurring")
def list_recurring():
    query = RecurringTransaction.query.filter_by(user_id=current_user_id())
    kind = request.args.get("kind")
    if kind:
        if kind not in KINDS:
            raise ValidationError({"kind": "Debe ser 'expense' o 'income'"})
        query = query.filter_by(kind=kind)
    today = date.today()
    items = [r.to_dict(today) for r in query.all()]
    # Por próxima fecha (las terminadas al final), y a igual fecha por descripción
    items.sort(key=lambda r: (r["next_date"] is None, r["next_date"] or "", r["description"]))
    return jsonify(items)


def _base(amount, account):
    """Equivalente estimado en la moneda principal, con la cotización de hoy (todavía no se
    sabe la del día del vencimiento); None si no hay cotización."""
    rate = movement_rate(date.today(), account, g.user)
    return str(to_base(amount, rate)) if rate is not None else None


@bp.get("/recurring/upcoming")
def upcoming():
    """Próximos vencimientos de hoy a `days` días (inclusive): repeticiones de las
    plantillas activas y cuotas de los planes en cuotas. Se calculan del calendario, no de
    los movimientos generados: aparecen también las del período actual que ya existen como
    movimiento con fecha adelantada (y las que todavía no se generaron)."""
    raw_days = request.args.get("days", UPCOMING_DEFAULT_DAYS)
    try:
        days = int(raw_days)
    except (TypeError, ValueError):
        days = 0
    if not 1 <= days <= UPCOMING_MAX_DAYS:
        raise ValidationError({"days": f"Debe ser un número entre 1 y {UPCOMING_MAX_DAYS}"})

    user_id = current_user_id()
    first = date.today()
    last = first + timedelta(days=days)
    items = []

    templates = RecurringTransaction.query.filter_by(user_id=user_id, active=True)
    for template in templates:
        for day in occurrences_between(template, first, last):
            items.append(
                {
                    "source": "recurring",
                    "source_id": template.id,
                    "kind": template.kind,
                    "description": template.description,
                    "amount": str(template.amount),
                    "currency": template.account.currency,
                    "base_amount": _base(template.amount, template.account),
                    "date": day.isoformat(),
                    "category": template.category.name,
                    "account": template.account.name,
                    "installment": None,
                }
            )

    for plan in InstallmentPlan.query.filter_by(user_id=user_id):
        amounts = installment_amounts(plan.total_amount, plan.installments)
        for number in range(1, plan.installments + 1):
            day = installment_date(plan.first_date, number)
            if day > last:
                break
            if day >= first:
                items.append(
                    {
                        "source": "installment",
                        "source_id": plan.id,
                        "kind": EXPENSE,
                        "description": plan.description,
                        "amount": str(amounts[number - 1]),
                        "currency": plan.account.currency,
                        "base_amount": _base(amounts[number - 1], plan.account),
                        "date": day.isoformat(),
                        "category": plan.category.name,
                        "account": plan.account.name,
                        "installment": f"{number}/{plan.installments}",
                    }
                )

    items.sort(key=lambda item: (item["date"], item["description"]))
    return jsonify(items)


@bp.post("/recurring")
def create_recurring():
    fields = validate_recurring(request.get_json(silent=True))
    _check_category(fields["category_id"], fields["kind"])
    fields["account_id"] = resolve_account(fields["account_id"])
    check_rate_available(fields["account_id"])
    if fields["start_date"] is None:
        fields["start_date"] = default_start(fields["frequency"], date.today())
    _check_start(fields["start_date"])
    _check_end(fields)
    check_quota(RecurringTransaction, current_user_id())
    check_quota(Expense if fields["kind"] == EXPENSE else Income, current_user_id())
    template = RecurringTransaction(user_id=current_user_id(), **fields)
    db.session.add(template)
    db.session.flush()  # necesita el id antes de generar sus movimientos
    generate_for_template(template)
    db.session.commit()
    return jsonify(template.to_dict()), 201


@bp.put("/recurring/<int:recurring_id>")
def update_recurring(recurring_id):
    template = get_owned_or_404(RecurringTransaction, recurring_id)
    fields = validate_recurring(request.get_json(silent=True))
    _check_category(fields["category_id"], fields["kind"])
    fields["account_id"] = resolve_account(fields["account_id"])
    check_rate_available(fields["account_id"])
    if fields["start_date"] is None:  # sin inicio en el cuerpo: se queda con el que tenía
        fields["start_date"] = template.start_date
    _check_start(fields["start_date"], template.start_date)
    _check_end(fields)
    for key, value in fields.items():
        setattr(template, key, value)
    generate_for_template(template)
    db.session.commit()
    return jsonify(template.to_dict())


@bp.delete("/recurring/<int:recurring_id>")
def delete_recurring(recurring_id):
    template = get_owned_or_404(RecurringTransaction, recurring_id)
    # Los movimientos ya generados no se borran, solo se desenganchan (quedan como
    # movimientos normales). Se hace acá, en vez de confiar en el ondelete=SET NULL de la
    # base de datos, porque SQLite (a diferencia de Postgres) no lo aplica salvo que se
    # pida por conexión.
    model = Expense if template.kind == EXPENSE else Income
    model.query.filter_by(recurring_id=template.id).update({"recurring_id": None})
    db.session.delete(template)
    db.session.commit()
    return "", 204
