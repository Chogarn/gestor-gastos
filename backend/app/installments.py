"""Compras en cuotas: cálculo de montos/fechas y generación de las cuotas como gastos.

Mismo criterio que las recurrentes (app/recurring.py): no hay tarea programada. Cada cuota
se crea como un Expense real cuando llega su mes, ya sea al entrar a la app (`require_login`
en app/auth.py, como mucho una vez por día por sesión) o al crear/editar el plan. Las cuotas
de meses futuros no existen como gastos: así no aparecen en las listas ni restan del saldo
antes de tiempo, y `InstallmentPlan.to_dict` las informa como pendientes.
"""
import calendar
from datetime import date
from decimal import ROUND_DOWN, Decimal

from . import db
from .models import Expense, InstallmentPlan, User
from .quotas import remaining
from .rates import movement_rate, to_base


def installment_amounts(total, count):
    """Montos de las `count` cuotas: iguales, redondeadas hacia abajo al centavo, y la
    diferencia que sobra va en la primera, así la suma da exactamente `total`
    (1000 en 3 → 333.34 + 333.33 + 333.33)."""
    base = (Decimal(total) / count).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
    return [Decimal(total) - base * (count - 1)] + [base] * (count - 1)


def installment_date(first_date, number):
    """Fecha de la cuota `number` (1 = la primera, en `first_date`): mismo día, `number - 1`
    meses después; si ese mes no tiene ese día, el último día del mes."""
    month = first_date.month - 1 + (number - 1)
    year, month = first_date.year + month // 12, month % 12 + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(first_date.day, last_day))


def generated_count(plan):
    """Cuántas cuotas del plan ya se generaron (el número de la última). Una cuota suelta no
    se puede borrar (routes/expenses.py da 409), así que no quedan huecos."""
    return (
        db.session.query(db.func.max(Expense.installment_number))
        .filter_by(installment_plan_id=plan.id)
        .scalar()
        or 0
    )


def generate_for_plan(plan, today=None):
    """Genera (sin commit) las cuotas que ya vencieron y faltan, hasta el mes actual inclusive
    (la cuota de este mes aparece aunque su día todavía no haya llegado, como las recurrentes).

    En una cuenta en otra moneda cada cuota se convierte con la cotización de su fecha; si
    no hay, se corta y se retoma en el próximo chequeo (igual que las recurrentes).

    `today` es solo para tests: por defecto usa la fecha real.
    """
    current_month = (today or date.today()).replace(day=1)
    amounts = installment_amounts(plan.total_amount, plan.installments)
    user = db.session.get(User, plan.user_id)
    room = None  # como en recurring.py
    for number in range(generated_count(plan) + 1, plan.installments + 1):
        day = installment_date(plan.first_date, number)
        if day.replace(day=1) > current_month:
            break
        if room is None:
            room = remaining(Expense, plan.user_id)
        if room == 0:
            break
        room -= 1
        rate = movement_rate(day, plan.account, user)
        if rate is None:
            break
        db.session.add(
            Expense(
                user_id=plan.user_id,
                amount=amounts[number - 1],
                exchange_rate=rate,
                base_amount=to_base(amounts[number - 1], rate),
                description=plan.description,
                date=day,
                category_id=plan.category_id,
                account_id=plan.account_id,
                installment_plan_id=plan.id,
                installment_number=number,
            )
        )


def generate_due_installments(user_id, today=None):
    """Pone al día las cuotas de todos los planes del usuario (y hace commit)."""
    for plan in InstallmentPlan.query.filter_by(user_id=user_id):
        generate_for_plan(plan, today=today)
    db.session.commit()
