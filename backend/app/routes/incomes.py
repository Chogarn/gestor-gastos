from flask import Blueprint, jsonify, request

from .. import db
from ..accounts import apply_conversion, resolve_account
from ..auth import current_user_id, get_owned_or_404, require_login
from ..export import transactions_csv
from ..filters import filtered_transactions
from ..models import INCOME, Category, Income
from ..quotas import check_quota
from ..schemas import ValidationError, validate_transaction
from ..suggest import MAX_DESCRIPTION, suggest_category

bp = Blueprint("incomes", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _check_category(category_id):
    category = db.session.get(Category, category_id)
    if category is None or category.user_id != current_user_id() or category.kind != INCOME:
        raise ValidationError({"category_id": "La categoría de ingreso no existe"})


@bp.get("/incomes")
def list_incomes():
    query = filtered_transactions(Income, request.args)
    return jsonify([i.to_dict() for i in query.all()])


@bp.get("/incomes/suggest-category")
def suggest_incomes_category():
    """Categoría que el usuario suele usar con esa descripción (ver app/suggest.py)."""
    description = request.args.get("description", "")
    if len(description) > MAX_DESCRIPTION:
        raise ValidationError({"description": f"Máximo {MAX_DESCRIPTION} caracteres"})
    return jsonify(category_id=suggest_category(Income, INCOME, description))


@bp.get("/incomes/export")
def export_incomes():
    """Los mismos filtros que el listado, como CSV para Excel (ver app/export.py)."""
    return transactions_csv(Income, INCOME, request.args)


@bp.post("/incomes")
def create_income():
    check_quota(Income, current_user_id())
    fields = validate_transaction(request.get_json(silent=True))
    _check_category(fields["category_id"])
    fields["account_id"] = resolve_account(fields["account_id"])
    apply_conversion(fields)
    income = Income(user_id=current_user_id(), **fields)
    db.session.add(income)
    db.session.commit()
    return jsonify(income.to_dict()), 201


@bp.put("/incomes/<int:income_id>")
def update_income(income_id):
    income = get_owned_or_404(Income, income_id)
    fields = validate_transaction(request.get_json(silent=True))
    _check_category(fields["category_id"])
    fields["account_id"] = resolve_account(fields["account_id"])
    # Sin `exchange_rate` en el body se vuelve a buscar la del día (pudo cambiar la fecha)
    apply_conversion(fields)
    for key, value in fields.items():
        setattr(income, key, value)
    db.session.commit()
    return jsonify(income.to_dict())


@bp.delete("/incomes/<int:income_id>")
def delete_income(income_id):
    income = get_owned_or_404(Income, income_id)
    db.session.delete(income)
    db.session.commit()
    return "", 204
