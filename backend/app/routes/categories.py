from flask import Blueprint, jsonify, request

from .. import db
from ..auth import current_user_id, get_owned_or_404, require_login
from ..models import EXPENSE, KINDS, Category
from ..quotas import check_quota
from ..schemas import ValidationError, validate_budget, validate_category, validate_icon

bp = Blueprint("categories", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


@bp.get("/categories")
def list_categories():
    query = Category.query.filter_by(user_id=current_user_id())
    kind = request.args.get("kind")
    if kind:
        if kind not in KINDS:
            raise ValidationError({"kind": "Debe ser 'expense' o 'income'"})
        query = query.filter_by(kind=kind)
    return jsonify([c.to_dict() for c in query.order_by(Category.kind, Category.name)])


@bp.post("/categories")
def create_category():
    data = request.get_json(silent=True)
    fields = validate_category(data)
    icon = validate_icon(data)
    user_id = current_user_id()
    if Category.query.filter_by(user_id=user_id, **fields).first():
        return jsonify(errors={"name": "Ya existe esa categoría"}), 409
    check_quota(Category, user_id)
    category = Category(user_id=user_id, icon=icon, **fields)
    db.session.add(category)
    db.session.commit()
    return jsonify(category.to_dict()), 201


@bp.put("/categories/<int:category_id>")
def update_category(category_id):
    """Edita el nombre, el presupuesto mensual y/o el ícono: solo cambia lo que venga en el cuerpo.
    El tipo (gasto/ingreso) no se puede cambiar. Se valida todo antes de aplicar nada,
    así un error en un campo no deja el otro cambiado a medias."""
    category = get_owned_or_404(Category, category_id)
    data = request.get_json(silent=True) or {}
    if "name" not in data and "budget" not in data and "icon" not in data:
        raise ValidationError({"category": "Falta 'name', 'budget' o 'icon'"})

    name = None
    if "name" in data:
        # Reusa la validación de alta; el tipo es siempre el de la categoría existente.
        name = validate_category({"name": data["name"], "kind": category.kind})["name"]
        duplicate = Category.query.filter(
            Category.user_id == category.user_id,
            Category.kind == category.kind,
            Category.name == name,
            Category.id != category.id,
        ).first()
        if duplicate:
            return jsonify(errors={"name": "Ya existe esa categoría"}), 409

    budget_given = "budget" in data
    if budget_given:
        if category.kind != EXPENSE:
            raise ValidationError({"budget": "Solo las categorías de gasto tienen presupuesto"})
        budget = validate_budget(data)

    icon_given = "icon" in data
    if icon_given:
        icon = validate_icon(data)

    if name is not None:
        category.name = name
    if budget_given:
        category.budget = budget
    if icon_given:
        category.icon = icon
    db.session.commit()
    return jsonify(category.to_dict())


@bp.delete("/categories/<int:category_id>")
def delete_category(category_id):
    category = get_owned_or_404(Category, category_id)
    if (
        category.expenses
        or category.incomes
        or category.recurring_transactions
        or category.installment_plans
    ):
        return (
            jsonify(errors={"category": "Tiene movimientos asociados, no se puede borrar"}),
            409,
        )
    db.session.delete(category)
    db.session.commit()
    return "", 204
