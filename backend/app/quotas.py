"""Topes de filas por usuario, para que nadie llene la base (que es de todos).

Son altos a propósito: con un uso normal no se llega. Dos pedidos simultáneos pueden pasarse
por alguna fila; no importa, solo hay que frenar el abuso.
"""

from . import db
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
)

# modelo -> (tope por usuario, cómo se llama en el mensaje)
QUOTAS = {
    Expense: (10_000, "gastos"),
    Income: (5_000, "ingresos"),
    Transfer: (5_000, "transferencias"),
    InstallmentPlan: (500, "compras en cuotas"),
    RecurringTransaction: (100, "recurrentes"),
    Category: (200, "categorías"),
    Account: (50, "cuentas"),
    SavingsGoal: (50, "metas"),
    GoalContribution: (5_000, "aportes"),
}


class QuotaExceeded(Exception):
    """La convierte en un 409 el manejador de create_app()."""

    def __init__(self, limit, label):
        super().__init__(f"Llegaste al máximo de {limit} {label}")


def remaining(model, user_id):
    """Cuántas filas más puede crear el usuario (0 si llegó al tope)."""
    query = db.select(db.func.count()).select_from(model)
    if model is GoalContribution:
        query = query.join(SavingsGoal).where(SavingsGoal.user_id == user_id)
    else:
        query = query.where(model.user_id == user_id)
    return max(0, QUOTAS[model][0] - db.session.scalar(query))


def check_quota(model, user_id):
    if remaining(model, user_id) == 0:
        raise QuotaExceeded(*QUOTAS[model])
