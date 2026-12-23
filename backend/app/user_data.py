"""Todos los datos de un usuario a la vez: descargarlos y borrarlos.

Al agregar una tabla con datos de usuarios, sumarla en las dos funciones.
"""

from datetime import datetime, timezone

from sqlalchemy.orm import selectinload

from . import db
from .accounts import account_balances
from .models import (
    Account,
    Category,
    Expense,
    GoalContribution,
    Income,
    InstallmentPlan,
    RecurringTransaction,
    SavingsGoal,
    Transfer,
    User,
)


def export_user_data(user):
    """Dict (listo para JSON) con todo lo que la app guarda del usuario. No incluye la huella
    de la contraseña ni la versión de sesión: son internos y no le sirven a nadie."""

    def rows(model, *relations):
        query = model.query.filter_by(user_id=user.id).order_by(model.id)
        return query.options(*(selectinload(getattr(model, r)) for r in relations)).all()

    balances = account_balances(user.id)
    contributions = {}
    for item in (
        GoalContribution.query.join(SavingsGoal, SavingsGoal.id == GoalContribution.goal_id)
        .filter(SavingsGoal.user_id == user.id)
        .order_by(GoalContribution.id)
    ):
        contributions.setdefault(item.goal_id, []).append(item.to_dict())

    generated = dict(
        db.session.query(Expense.installment_plan_id, db.func.max(Expense.installment_number))
        .filter(Expense.user_id == user.id, Expense.installment_plan_id.isnot(None))
        .group_by(Expense.installment_plan_id)
        .all()
    )
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "user": user.to_dict(),
        "accounts": [a.to_dict(balances[a.id]) for a in rows(Account)],
        "categories": [c.to_dict() for c in rows(Category)],
        "expenses": [e.to_dict() for e in rows(Expense, "category", "account", "installment_plan")],
        "incomes": [i.to_dict() for i in rows(Income, "category", "account")],
        "transfers": [t.to_dict() for t in rows(Transfer, "from_account", "to_account")],
        "recurring": [r.to_dict() for r in rows(RecurringTransaction, "category", "account")],
        "installment_plans": [
            p.to_dict(generated.get(p.id, 0)) for p in rows(InstallmentPlan, "category", "account")
        ],
        "goals": [
            {
                "id": goal.id,
                "name": goal.name,
                "target_amount": str(goal.target_amount),
                "target_date": goal.target_date.isoformat() if goal.target_date else None,
                "account_id": goal.account_id,
                "contributions": contributions.get(goal.id, []),
            }
            for goal in rows(SavingsGoal)
        ],
    }


def delete_users(user_ids):
    """Borra usuarios con todos sus datos (sin commit). Explícito tabla por tabla, en orden
    de dependencias: SQLite no aplica los ON DELETE (ver CLAUDE.md, recurrentes)."""
    if not user_ids:
        return
    goal_ids = db.session.query(SavingsGoal.id).filter(SavingsGoal.user_id.in_(user_ids))
    GoalContribution.query.filter(GoalContribution.goal_id.in_(goal_ids)).delete(
        synchronize_session=False
    )
    for model in (
        SavingsGoal,
        Expense,  # antes que plantillas y planes de cuotas, que lo referencian
        Income,
        Transfer,
        RecurringTransaction,
        InstallmentPlan,
        Account,
        Category,
    ):
        model.query.filter(model.user_id.in_(user_ids)).delete(synchronize_session=False)
    User.query.filter(User.id.in_(user_ids)).delete(synchronize_session=False)
