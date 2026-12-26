"""Generación de movimientos a partir de plantillas recurrentes (RecurringTransaction).

No hay ninguna tarea programada: se pone al día "al entrar a la app" (ver `require_login`
en `app/auth.py`, que llama a `generate_due_recurring` como mucho una vez por día por sesión)
y también justo al crear o editar una plantilla, para que la repetición actual aparezca al
toque. Qué fechas le tocan a cada plantilla (semanal, mensual o anual, con su inicio y su
fin) lo decide `app/schedule.py`.
"""
from datetime import date

from . import db
from .models import EXPENSE, Expense, Income, RecurringTransaction, User
from .quotas import remaining
from .rates import movement_rate, to_base
from .schedule import occurrences, period_start


def generate_for_template(template, today=None):
    """Genera (sin hacer commit) los movimientos que falten para esta plantilla, hasta el
    período actual inclusive (esta semana para las semanales, este mes para las mensuales y
    anuales: la repetición aparece aunque su día todavía no haya llegado). No hace nada si
    está pausada. La llaman `generate_due_recurring` (todas las plantillas del usuario) y las
    rutas de alta/edición (para esa plantilla, al toque).

    Solo genera fechas de períodos **posteriores** al del último movimiento ya generado: así
    editar el día (o la frecuencia) no duplica el período actual, y borrar un movimiento
    generado no hace que vuelva a aparecer.

    Si estuvo pausada, al reactivarla recupera de una vez los períodos de atraso — igual que
    si la app hubiese estado apagada ese tiempo: no hay forma de saber "cuándo" habría tocado
    generar cada uno, así que se tratan igual que cualquier otro atraso.

    Si la cuenta está en otra moneda, cada movimiento se convierte con la cotización de su
    fecha (`app/rates.py`); si no hay ninguna, se corta ahí y se retoma en el próximo
    chequeo (no se saltea la fecha: la siguiente generación arranca desde la última creada).

    `today` es solo para tests: por defecto usa la fecha real.
    """
    if not template.active:
        return
    user = db.session.get(User, template.user_id)

    model = Expense if template.kind == EXPENSE else Income
    last = (
        db.session.query(db.func.max(model.date))
        .filter_by(recurring_id=template.id)
        .scalar()
    )
    frequency = template.frequency
    current_period = period_start(frequency, today or date.today())
    last_period = period_start(frequency, last) if last else None

    room = None  # lugar hasta el tope del usuario; se cuenta solo si hay algo que generar
    for day in occurrences(template):
        if period_start(frequency, day) > current_period:
            break
        if last_period is not None and period_start(frequency, day) <= last_period:
            continue
        if room is None:
            room = remaining(model, template.user_id)
        if room == 0:
            break
        room -= 1
        rate = movement_rate(day, template.account, user)
        if rate is None:
            break
        db.session.add(
            model(
                user_id=template.user_id,
                amount=template.amount,
                exchange_rate=rate,
                base_amount=to_base(template.amount, rate),
                description=template.description,
                date=day,
                category_id=template.category_id,
                account_id=template.account_id,
                recurring_id=template.id,
            )
        )


def generate_due_recurring(user_id, today=None):
    """Pone al día todas las plantillas activas del usuario (varios períodos atrasados incluidos)."""
    templates = RecurringTransaction.query.filter_by(user_id=user_id, active=True).all()
    for template in templates:
        generate_for_template(template, today=today)
    db.session.commit()
