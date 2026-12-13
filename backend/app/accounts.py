"""Cuentas: cuenta por defecto, validación de pertenencia y cálculo de saldos."""

from collections import defaultdict
from datetime import date
from decimal import Decimal

from flask import g

from . import db
from .auth import current_user_id
from .models import (
    ACCOUNT_CURRENCIES,
    DEFAULT_ACCOUNT_NAME,
    Account,
    Expense,
    Income,
    InstallmentPlan,
    RecurringTransaction,
    SavingsGoal,
    Transfer,
    User,
)
from .rates import movement_rate, to_base
from .schemas import ValidationError


def seed_account(user_id):
    """Crea la cuenta por defecto si el usuario no tiene ninguna (no hace commit)."""
    if not Account.query.filter_by(user_id=user_id).first():
        user = db.session.get(User, user_id)
        db.session.add(
            Account(user_id=user_id, name=DEFAULT_ACCOUNT_NAME, kind="other", currency=user.currency)
        )


def account_currencies(user):
    """Monedas en que puede estar una cuenta: la principal del usuario primero (la que se
    usa por defecto) y después las de ACCOUNT_CURRENCIES."""
    return (user.currency, *(c for c in ACCOUNT_CURRENCIES if c != user.currency))


def apply_conversion(fields):
    """Completa `exchange_rate` y `base_amount` de un gasto o ingreso ya validado (con su
    `account_id` resuelto): en la moneda principal la cotización es 1; si no, la que vino en
    el body o, si no vino, la del día del movimiento (400 si no se puede obtener)."""
    account = db.session.get(Account, fields["account_id"])
    if account.currency == g.user.currency:
        rate = Decimal(1)
    else:
        rate = fields.get("exchange_rate") or movement_rate(fields["date"], account, g.user)
        if rate is None:
            raise ValidationError(
                {"exchange_rate": "No se pudo obtener la cotización de ese día: cárgala a mano"}
            )
    fields["exchange_rate"] = rate
    fields["base_amount"] = to_base(fields["amount"], rate)
    return fields


def check_rate_available(account_id):
    """Para plantillas recurrentes y compras en cuotas en una cuenta en otra moneda: sus
    movimientos se generan después, solos, con la cotización de cada fecha. Exige que hoy
    haya alguna (así queda una de respaldo guardada si después la API no responde)."""
    account = db.session.get(Account, account_id)
    if movement_rate(date.today(), account, g.user) is None:
        raise ValidationError(
            {
                "account_id": f"No se pudo obtener la cotización de {account.currency}: "
                "prueba de nuevo más tarde"
            }
        )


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
    # Lo que entra en la de destino: `to_amount` si eran de monedas distintas
    add(Transfer.to_account_id, db.func.coalesce(Transfer.to_amount, Transfer.amount), 1, Transfer)
    add(Transfer.from_account_id, Transfer.amount, -1, Transfer)
    return balances


def base_balances(accounts, balances, user):
    """{account_id: saldo en la moneda principal} con la cotización de hoy; None en las
    cuentas cuya cotización no se pudo obtener."""
    today = date.today()
    result = {}
    for account in accounts:
        rate = movement_rate(today, account, user)
        result[account.id] = to_base(balances[account.id], rate) if rate is not None else None
    return result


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
