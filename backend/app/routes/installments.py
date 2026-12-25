from flask import Blueprint, jsonify, request

from .. import db
from ..accounts import check_rate_available, resolve_account
from ..auth import current_user_id, get_owned_or_404, require_login
from ..installments import generate_for_plan
from ..models import EXPENSE, Category, Expense, InstallmentPlan
from ..quotas import check_quota
from ..schemas import ValidationError, validate_installment_plan

bp = Blueprint("installments", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _check_category(category_id):
    category = db.session.get(Category, category_id)
    if category is None or category.user_id != current_user_id() or category.kind != EXPENSE:
        raise ValidationError({"category_id": "La categoría de gasto no existe"})


def _validated_fields():
    fields = validate_installment_plan(request.get_json(silent=True))
    _check_category(fields["category_id"])
    fields["account_id"] = resolve_account(fields["account_id"])
    check_rate_available(fields["account_id"])
    return fields


def _generated_counts(plan_ids):
    """{plan_id: cuotas generadas} con una sola consulta agrupada."""
    if not plan_ids:
        return {}
    rows = (
        db.session.query(Expense.installment_plan_id, db.func.max(Expense.installment_number))
        .filter(Expense.installment_plan_id.in_(plan_ids))
        .group_by(Expense.installment_plan_id)
    )
    return dict(rows.all())


def _plan_dict(plan):
    return plan.to_dict(_generated_counts([plan.id]).get(plan.id, 0))


@bp.get("/installments")
def list_installments():
    """Compras en cuotas del usuario: primero las que tienen cuotas pendientes, después las
    terminadas; dentro de cada grupo, las más recientes primero."""
    plans = (
        InstallmentPlan.query.filter_by(user_id=current_user_id())
        .order_by(InstallmentPlan.first_date.desc(), InstallmentPlan.id.desc())
        .all()
    )
    counts = _generated_counts([p.id for p in plans])
    result = [p.to_dict(counts.get(p.id, 0)) for p in plans]
    result.sort(key=lambda p: p["pending"] == 0)  # sort estable: mantiene el orden por fecha
    return jsonify(result)


@bp.post("/installments")
def create_installment_plan():
    check_quota(InstallmentPlan, current_user_id())
    check_quota(Expense, current_user_id())
    plan = InstallmentPlan(user_id=current_user_id(), **_validated_fields())
    db.session.add(plan)
    db.session.flush()  # necesita el id antes de generar sus cuotas
    generate_for_plan(plan)
    db.session.commit()
    return jsonify(_plan_dict(plan)), 201


@bp.put("/installments/<int:plan_id>")
def update_installment_plan(plan_id):
    """Edita la compra y vuelve a generar sus cuotas desde cero con los datos nuevos (si
    cambió el monto, la cantidad o la fecha, las cuotas viejas ya no sirven). Los cambios
    hechos a mano en alguna cuota suelta se pierden."""
    plan = get_owned_or_404(InstallmentPlan, plan_id)
    fields = _validated_fields()
    Expense.query.filter_by(installment_plan_id=plan.id).delete()
    for key, value in fields.items():
        setattr(plan, key, value)
    db.session.flush()
    generate_for_plan(plan)
    db.session.commit()
    return jsonify(_plan_dict(plan))


@bp.delete("/installments/<int:plan_id>")
def delete_installment_plan(plan_id):
    """Borra la compra y todas sus cuotas ya generadas: a diferencia de una recurrente, es
    una sola compra, y dejar cuotas sueltas sin la compra no tendría sentido."""
    plan = get_owned_or_404(InstallmentPlan, plan_id)
    Expense.query.filter_by(installment_plan_id=plan.id).delete()
    db.session.delete(plan)
    db.session.commit()
    return "", 204
