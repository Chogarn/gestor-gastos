from flask import Blueprint, jsonify, request

from .. import db
from ..accounts import apply_conversion, resolve_account
from ..auth import current_user_id, get_owned_or_404, require_login
from ..export import transactions_csv
from ..filters import filtered_transactions
from ..models import EXPENSE, Category, Expense
from ..quotas import check_quota
from ..schemas import ValidationError, validate_transaction
from ..suggest import MAX_DESCRIPTION, suggest_category

bp = Blueprint("expenses", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _check_category(category_id):
    category = db.session.get(Category, category_id)
    if category is None or category.user_id != current_user_id() or category.kind != EXPENSE:
        raise ValidationError({"category_id": "La categoría de gasto no existe"})


@bp.get("/expenses")
def list_expenses():
    query = filtered_transactions(Expense, request.args)
    return jsonify([e.to_dict() for e in query.all()])


@bp.get("/expenses/suggest-category")
def suggest_expenses_category():
    """Categoría que el usuario suele usar con esa descripción (ver app/suggest.py)."""
    description = request.args.get("description", "")
    if len(description) > MAX_DESCRIPTION:
        raise ValidationError({"description": f"Máximo {MAX_DESCRIPTION} caracteres"})
    return jsonify(category_id=suggest_category(Expense, EXPENSE, description))


@bp.get("/expenses/export")
def export_expenses():
    """Los mismos filtros que el listado, como CSV para Excel (ver app/export.py)."""
    return transactions_csv(Expense, EXPENSE, request.args)


@bp.post("/expenses")
def create_expense():
    check_quota(Expense, current_user_id())
    fields = validate_transaction(request.get_json(silent=True))
    _check_category(fields["category_id"])
    fields["account_id"] = resolve_account(fields["account_id"])
    apply_conversion(fields)
    expense = Expense(user_id=current_user_id(), **fields)
    db.session.add(expense)
    db.session.commit()
    return jsonify(expense.to_dict()), 201


@bp.put("/expenses/<int:expense_id>")
def update_expense(expense_id):
    expense = get_owned_or_404(Expense, expense_id)
    fields = validate_transaction(request.get_json(silent=True))
    _check_category(fields["category_id"])
    fields["account_id"] = resolve_account(fields["account_id"])
    # Sin `exchange_rate` en el body se vuelve a buscar la del día (pudo cambiar la fecha)
    apply_conversion(fields)
    for key, value in fields.items():
        setattr(expense, key, value)
    db.session.commit()
    return jsonify(expense.to_dict())


@bp.delete("/expenses/<int:expense_id>")
def delete_expense(expense_id):
    expense = get_owned_or_404(Expense, expense_id)
    if expense.installment_plan_id is not None:
        # Borrarla sola dejaría la compra con un hueco (y la generación no la repondría):
        # las cuotas se borran todas juntas, borrando la compra.
        return (
            jsonify(
                errors={
                    "expense": "Es una cuota de una compra en cuotas: borra la compra entera "
                    "desde Gastos → Recurrentes → Cuotas"
                }
            ),
            409,
        )
    db.session.delete(expense)
    db.session.commit()
    return "", 204
