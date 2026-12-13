"""Calendario de las plantillas recurrentes: qué fechas les tocan, sin tocar la base de datos.

Lo usan `app/recurring.py` (para generar los movimientos), `RecurringTransaction.to_dict`
(próxima fecha) y la vista de próximos vencimientos. Funciona con cualquier objeto que tenga
los campos de la plantilla (`frequency`, `day_of_month`, `day_of_week`, `month_of_year`,
`start_date`, `end_date`, `max_occurrences`).

Regla general: las fechas van desde `start_date` (inclusive) en adelante, y se cortan en
`end_date` (inclusive) o después de `max_occurrences` repeticiones, lo que corresponda (no
pueden estar las dos). Si el mes no tiene el día pedido (31 en abril, 29 de febrero en un
año no bisiesto), se usa el último día del mes.
"""
import calendar
from datetime import date, timedelta

WEEKLY = "weekly"
MONTHLY = "monthly"
YEARLY = "yearly"
FREQUENCIES = (WEEKLY, MONTHLY, YEARLY)


def clamp_day(year, month, day):
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def period_start(frequency, d):
    """Inicio del período al que pertenece `d`: el lunes de su semana para las semanales, el
    día 1 de su mes para las mensuales y anuales. Un movimiento se genera apenas empieza su
    período (el del mes en curso aparece aunque su día todavía no llegó, como siempre)."""
    if frequency == WEEKLY:
        return d - timedelta(days=d.weekday())
    return d.replace(day=1)


def default_start(frequency, today):
    """Inicio por defecto de una plantilla nueva: el comienzo del período actual, así la
    repetición de esta semana/este mes se genera al crearla (aunque su día ya haya pasado)."""
    return period_start(frequency, today)


def _raw_dates(t):
    """Fechas del calendario desde `start_date`, sin cortar por el final (generador infinito)."""
    start = t.start_date
    if t.frequency == WEEKLY:
        current = start + timedelta(days=(t.day_of_week - start.weekday()) % 7)
        while True:
            yield current
            current += timedelta(days=7)
    elif t.frequency == YEARLY:
        year = start.year
        if clamp_day(year, t.month_of_year, t.day_of_month) < start:
            year += 1
        while True:
            yield clamp_day(year, t.month_of_year, t.day_of_month)
            year += 1
    else:
        year, month = start.year, start.month
        while True:
            current = clamp_day(year, month, t.day_of_month)
            if current >= start:
                yield current
            year, month = year + (month == 12), month % 12 + 1


def occurrences(t):
    """Fechas que le tocan a la plantilla, en orden, respetando `end_date`/`max_occurrences`.
    Termina si la plantilla tiene fin; si no, es infinito (cortar desde afuera)."""
    for number, current in enumerate(_raw_dates(t), start=1):
        if t.max_occurrences is not None and number > t.max_occurrences:
            return
        if t.end_date is not None and current > t.end_date:
            return
        yield current


def next_occurrence(t, today):
    """Primera fecha de la plantilla a partir de hoy (inclusive), o None si ya terminó."""
    for current in occurrences(t):
        if current >= today:
            return current
    return None


def occurrences_between(t, first, last):
    """Fechas de la plantilla entre `first` y `last`, ambos inclusive."""
    result = []
    for current in occurrences(t):
        if current > last:
            break
        if current >= first:
            result.append(current)
    return result
