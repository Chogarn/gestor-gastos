"""Metas de ahorro y sus aportes/retiros (ver SavingsGoal en app/models.py)."""
from collections import defaultdict
from decimal import Decimal

from flask import Blueprint, g, jsonify, request

from .. import db
from ..accounts import account_balances, resolve_account
from ..auth import current_user_id, get_owned_or_404, require_login
from ..models import GoalContribution, SavingsGoal
from ..quotas import check_quota
from ..schemas import ValidationError, validate_contribution, validate_goal

bp = Blueprint("goals", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _contribution_totals(goal_ids):
    """{goal_id: suma de aportes} con una sola consulta agrupada."""
    totals = defaultdict(Decimal)
    if goal_ids:
        rows = (
            db.session.query(GoalContribution.goal_id, db.func.sum(GoalContribution.amount))
            .filter(GoalContribution.goal_id.in_(goal_ids))
            .group_by(GoalContribution.goal_id)
        )
        for goal_id, total in rows:
            totals[goal_id] = Decimal(total or 0)
    return totals


def _saved_amounts(goals):
    """{goal_id: lo ahorrado}: el saldo de la cuenta vinculada, o la suma de sus aportes."""
    totals = _contribution_totals([g.id for g in goals])
    balances = account_balances(current_user_id()) if any(g.account_id for g in goals) else {}
    return {g.id: balances[g.account_id] if g.account_id else totals[g.id] for g in goals}


def _goal_response(goal):
    return goal.to_dict(_saved_amounts([goal])[goal.id], currency=g.user.currency)


def _name_conflict():
    return jsonify(errors={"name": "Ya tienes una meta con ese nombre"}), 409


def _name_taken(name, exclude_id=None):
    query = SavingsGoal.query.filter_by(user_id=current_user_id(), name=name)
    if exclude_id is not None:
        query = query.filter(SavingsGoal.id != exclude_id)
    return query.first() is not None


def _validated_fields():
    fields = validate_goal(request.get_json(silent=True))
    # Una cuenta ajena o inexistente da el mismo 400 que en movimientos. Sin account_id no se
    # usa la cuenta por defecto (a diferencia de los movimientos): null = meta con aportes.
    if fields["account_id"] is not None:
        fields["account_id"] = resolve_account(fields["account_id"])
    return fields


@bp.get("/goals")
def list_goals():
    """Metas del usuario: primero las que faltan (por fecha objetivo, las sin fecha al
    final), después las cumplidas."""
    goals = SavingsGoal.query.filter_by(user_id=current_user_id()).all()
    saved = _saved_amounts(goals)
    items = [goal.to_dict(saved[goal.id], currency=g.user.currency) for goal in goals]
    items.sort(
        key=lambda i: (i["completed"], i["target_date"] is None, i["target_date"] or "", i["name"])
    )
    return jsonify(items)


@bp.post("/goals")
def create_goal():
    fields = _validated_fields()
    if _name_taken(fields["name"]):
        return _name_conflict()
    check_quota(SavingsGoal, current_user_id())
    goal = SavingsGoal(user_id=current_user_id(), **fields)
    db.session.add(goal)
    db.session.commit()
    return jsonify(_goal_response(goal)), 201


@bp.put("/goals/<int:goal_id>")
def update_goal(goal_id):
    """Edita todo. Vincular a una cuenta una meta que tiene aportes es un 409: habría que
    decidir qué hacer con ellos (se borran a mano antes)."""
    goal = get_owned_or_404(SavingsGoal, goal_id)
    fields = _validated_fields()
    if _name_taken(fields["name"], exclude_id=goal.id):
        return _name_conflict()
    if fields["account_id"] is not None and GoalContribution.query.filter_by(goal_id=goal.id).first():
        return (
            jsonify(
                errors={
                    "account_id": "La meta tiene aportes cargados: bórralos antes de vincularla a una cuenta"
                }
            ),
            409,
        )
    for key, value in fields.items():
        setattr(goal, key, value)
    db.session.commit()
    return jsonify(_goal_response(goal))


@bp.delete("/goals/<int:goal_id>")
def delete_goal(goal_id):
    """Borra la meta y sus aportes (no mueve plata: los aportes eran virtuales). Los aportes
    se borran acá y no solo por el ON DELETE CASCADE, que SQLite no aplica (ver CLAUDE.md)."""
    goal = get_owned_or_404(SavingsGoal, goal_id)
    GoalContribution.query.filter_by(goal_id=goal.id).delete()
    db.session.delete(goal)
    db.session.commit()
    return "", 204


# --- Aportes y retiros ---


@bp.get("/goals/<int:goal_id>/contributions")
def list_contributions(goal_id):
    goal = get_owned_or_404(SavingsGoal, goal_id)
    rows = (
        GoalContribution.query.filter_by(goal_id=goal.id)
        .order_by(GoalContribution.date.desc(), GoalContribution.id.desc())
        .all()
    )
    return jsonify([c.to_dict() for c in rows])


@bp.post("/goals/<int:goal_id>/contributions")
def add_contribution(goal_id):
    """Aporte o retiro. Devuelve la meta actualizada (para refrescar la barra)."""
    goal = get_owned_or_404(SavingsGoal, goal_id)
    if goal.account_id is not None:
        return (
            jsonify(
                errors={
                    "goal": "Esta meta sigue el saldo de una cuenta: para ahorrar, transfiere a esa cuenta"
                }
            ),
            409,
        )
    fields = validate_contribution(request.get_json(silent=True))
    saved = _contribution_totals([goal.id])[goal.id]
    if saved + fields["amount"] < 0:
        raise ValidationError({"amount": "No puedes retirar más de lo ahorrado"})
    check_quota(GoalContribution, current_user_id())
    db.session.add(GoalContribution(goal_id=goal.id, **fields))
    db.session.commit()
    return jsonify(_goal_response(goal)), 201


@bp.delete("/goals/<int:goal_id>/contributions/<int:contribution_id>")
def delete_contribution(goal_id, contribution_id):
    """Borrar un aporte puede dejar lo ahorrado en negativo si después hubo retiros: se
    rechaza (400) para que la meta nunca quede con saldo negativo."""
    goal = get_owned_or_404(SavingsGoal, goal_id)
    contribution = db.session.get(GoalContribution, contribution_id)
    if contribution is None or contribution.goal_id != goal.id:
        return jsonify(errors={"contribution": "No existe"}), 404
    saved = _contribution_totals([goal.id])[goal.id]
    if saved - contribution.amount < 0:
        raise ValidationError(
            {"contribution": "Sin este aporte lo ahorrado quedaría en negativo: borra antes los retiros"}
        )
    db.session.delete(contribution)
    db.session.commit()
    return jsonify(_goal_response(goal))
