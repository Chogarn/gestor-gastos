"""Cuentas: cuenta por defecto, validación de pertenencia y cálculo de saldos."""

from collections import defaultdict
from decimal import Decimal

from . import db
from .auth import current_user_id
from .models import (
    DEFAULT_ACCOUNT_NAME,
    Account,
    Expense,
    Income,
    InstallmentPlan,
    RecurringTransaction,
    SavingsGoal,
    Transfer,
)
from .schemas import ValidationError


def seed_account(user_id):
    """Crea la cuenta por defecto si el usuario no tiene ninguna (no hace commit)."""
    if not Account.query.filter_by(user_id=user_id).first():
        db.session.add(Account(user_id=user_id, name=DEFAULT_ACCOUNT_NAME, kind="other"))


def default_account(user_id):
    """La cuenta más antigua del usuario: donde va un movimiento si no se indica cuenta."""
    return Account.query.filter_by(user_id=user_id).order_by(Account.id).first()


def resolve_account(account_id, field="account_id"):
    """Id de cuenta a usar: la indicada (si es del usuario actual) o la por defecto.

    Una cuenta ajena o inexistente da el mismo error de validación, para no revelar que
    existe (mismo criterio que `_check_category` en las rutas).
    """
    user_id = current_user_id()
    if account_id is None:
        account = default_account(user_id)
        if account is None:  # no debería pasar: el registro y la migración crean una
            raise ValidationError({field: "No tienes ninguna cuenta"})
        return account.id
    account = db.session.get(Account, account_id)
    if account is None or account.user_id != user_id:
        raise ValidationError({field: "La cuenta no existe"})
    return account.id


def account_balances(user_id):
    """{account_id: saldo} de todas las cuentas del usuario, con 4 consultas agrupadas
    (no una por cuenta): saldo inicial + ingresos - gastos + recibido - enviado."""
    balances = defaultdict(Decimal)
    for account in Account.query.filter_by(user_id=user_id):
        balances[account.id] += account.initial_balance

    def add(column, amount_column, sign, model):
        rows = (
            db.session.query(column, db.func.sum(amount_column))
            .filter(model.user_id == user_id)
            .group_by(column)
        )
        for account_id, total in rows:
            balances[account_id] += sign * Decimal(total or 0)

    add(Income.account_id, Income.amount, 1, Income)
    add(Expense.account_id, Expense.amount, -1, Expense)
    add(Transfer.to_account_id, Transfer.amount, 1, Transfer)
    add(Transfer.from_account_id, Transfer.amount, -1, Transfer)
    return balances


def account_in_use(account):
    """True si algún movimiento, plantilla, compra en cuotas, transferencia o meta de ahorro
    usa la cuenta."""
    checks = (
        Expense.query.filter_by(account_id=account.id),
        Income.query.filter_by(account_id=account.id),
        RecurringTransaction.query.filter_by(account_id=account.id),
        InstallmentPlan.query.filter_by(account_id=account.id),
        SavingsGoal.query.filter_by(account_id=account.id),
        Transfer.query.filter(
            (Transfer.from_account_id == account.id) | (Transfer.to_account_id == account.id)
        ),
    )
    return any(db.session.query(q.exists()).scalar() for q in checks)
