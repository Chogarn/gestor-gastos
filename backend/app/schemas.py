import calendar
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

from .models import ACCOUNT_KINDS, DOLLAR_TYPES
from .schedule import FREQUENCIES, MONTHLY, WEEKLY, YEARLY


class ValidationError(Exception):
    def __init__(self, errors):
        self.errors = errors


def parse_month(value):
    """'YYYY-MM' -> (primer día del mes, primer día del mes siguiente)."""
    try:
        start = datetime.strptime(value, "%Y-%m").date()
    except (TypeError, ValueError):
        raise ValidationError({"month": "Formato esperado: YYYY-MM"})
    end = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    return start, end


MAX_LIMIT = 100


def parse_limit(value):
    """`?limit=N` opcional (1 a MAX_LIMIT). Devuelve None si no se indicó."""
    if value is None:
        return None
    try:
        limit = int(value)
    except ValueError:
        limit = 0
    if not 1 <= limit <= MAX_LIMIT:
        raise ValidationError({"limit": f"Debe ser un número entre 1 y {MAX_LIMIT}"})
    return limit


def _validate_amount(data, errors):
    try:
        amount = Decimal(str(data.get("amount")))
        if not amount.is_finite() or amount <= 0:
            raise InvalidOperation
        return amount.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        errors["amount"] = "Debe ser un número mayor que 0"
        return None


def _validate_description(data, errors):
    description = (data.get("description") or "").strip()
    if not description or len(description) > 200:
        errors["description"] = "Obligatoria, máximo 200 caracteres"
    return description


def _validate_common(data, errors):
    """Valida monto, descripción y fecha (comunes a gastos e ingresos)."""
    amount = _validate_amount(data, errors)
    description = _validate_description(data, errors)

    try:
        day = date.fromisoformat(data.get("date"))
    except (TypeError, ValueError):
        errors["date"] = "Formato esperado: YYYY-MM-DD"
        day = None

    return {"amount": amount, "description": description, "date": day}


def _is_id(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _validate_account_id(data, errors):
    """`account_id` opcional: si no viene (o es null) la ruta usa la cuenta por defecto del
    usuario (ver `resolve_account` en app/accounts.py). Así los clientes que no conocen las
    cuentas siguen funcionando igual que antes."""
    account_id = data.get("account_id")
    if account_id is not None and not _is_id(account_id):
        errors["account_id"] = "Debe ser un id de cuenta"
    return account_id


MAX_RATE = Decimal("1000000000")


def validate_rate(data, errors, field="exchange_rate"):
    """Cotización opcional (cuánto vale 1 unidad de la moneda de la cuenta en la moneda
    principal): positiva, hasta 10 decimales. None si no vino: la ruta la busca sola."""
    raw = data.get(field)
    if raw in (None, "") or isinstance(raw, bool):
        if isinstance(raw, bool):
            errors[field] = "Debe ser un número mayor que 0"
        return None
    try:
        rate = Decimal(str(raw))
        if not rate.is_finite() or rate <= 0 or rate > MAX_RATE:
            raise InvalidOperation
        rate = rate.quantize(Decimal("0.0000000001"))
        if rate <= 0:
            raise InvalidOperation
        return rate
    except (InvalidOperation, ValueError):
        errors[field] = "Debe ser un número mayor que 0"
        return None


def validate_transaction(data):
    """Valida un gasto o un ingreso (mismos campos) y devuelve los valores ya convertidos.
    `exchange_rate` es opcional y solo importa si la cuenta está en otra moneda."""
    errors = {}
    data = data or {}
    fields = _validate_common(data, errors)

    category_id = data.get("category_id")
    if not _is_id(category_id):
        errors["category_id"] = "Debe ser un id de categoría"
    account_id = _validate_account_id(data, errors)
    exchange_rate = validate_rate(data, errors)

    if errors:
        raise ValidationError(errors)
    return {
        **fields,
        "category_id": category_id,
        "account_id": account_id,
        "exchange_rate": exchange_rate,
    }


MIN_PASSWORD = 8
MAX_PASSWORD = 128
MAX_NAME = 80


# Contraseñas muy comunes (minúsculas, una por línea); se cargan una sola vez al importar.
COMMON_PASSWORDS = frozenset(
    line.strip()
    for line in (Path(__file__).parent / "common_passwords.txt").read_text(encoding="utf-8").splitlines()
    if line.strip()
)


def password_error(password, email=None):
    """Mensaje de error si la contraseña no es aceptable; None si es válida.

    Además de la longitud, rechaza las contraseñas muy comunes, un solo carácter repetido
    y las que contienen la parte local del email (si tiene 4+ caracteres).
    """
    if not (isinstance(password, str) and MIN_PASSWORD <= len(password) <= MAX_PASSWORD):
        return f"Debe tener entre {MIN_PASSWORD} y {MAX_PASSWORD} caracteres"
    lowered = password.lower()
    if lowered in COMMON_PASSWORDS:
        return "Es una contraseña demasiado común; elige otra"
    if len(set(password)) == 1:
        return "No puede ser un único carácter repetido"
    local = (email or "").partition("@")[0].lower()
    if len(local) >= 4 and local in lowered:
        return "No puede contener tu email"
    return None


# Lista curada, no las ~180 de ISO 4217 (se puede ampliar). Debe coincidir con
# `CURRENCIES` en frontend/lib/currencies.ts.
CURRENCIES = {"USD", "EUR", "ARS", "UYU", "MXN", "CLP", "COP", "PEN", "BRL", "GBP"}


def validate_profile(data):
    """Nombre para mostrar (opcional, vacío = sin nombre), moneda principal y dólar para
    convertir pesos argentinos.

    `currency` y `dollar_rate` son opcionales en el body: si no vienen, se dejan como
    estaban (para no romper un PATCH que solo mande `name`, como ya podía hacerse).
    """
    data = data or {}
    name = (data.get("name") or "").strip()
    if len(name) > MAX_NAME:
        raise ValidationError({"name": f"Máximo {MAX_NAME} caracteres"})

    result = {"name": name or None}
    if "currency" in data:
        currency = str(data.get("currency") or "").strip().upper()
        if currency not in CURRENCIES:
            raise ValidationError({"currency": "Moneda no soportada"})
        result["currency"] = currency
    if "dollar_rate" in data:
        if data.get("dollar_rate") not in DOLLAR_TYPES:
            raise ValidationError({"dollar_rate": "Tipo de dólar no válido"})
        result["dollar_rate"] = data["dollar_rate"]
    return result


MAX_OCCURRENCES = 1000

MONTH_NAMES = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)


def _int_in_range(data, field, low, high, errors, message):
    value = data.get(field)
    if not isinstance(value, int) or isinstance(value, bool) or not low <= value <= high:
        errors[field] = message
        return None
    return value


def _optional_date(data, field, errors):
    value = data.get(field)
    if value in (None, ""):
        return None
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        errors[field] = "Formato esperado: YYYY-MM-DD"
        return None


def validate_recurring(data):
    """Valida una plantilla de gasto/ingreso recurrente.

    Según `frequency` (por defecto "monthly", así los clientes viejos siguen andando):
    - weekly: `day_of_week` 0 (lunes) a 6 (domingo)
    - monthly: `day_of_month` 1 a 31
    - yearly: `month_of_year` 1 a 12 y `day_of_month` (que exista en ese mes; el 29 de
      febrero vale y cae el 28 en los años no bisiestos)
    Los campos de las otras frecuencias se ignoran y se guardan en NULL.

    `start_date` es opcional: si falta devuelve None y la ruta decide (al crear, el inicio
    del período actual; al editar, el que ya tenía). El fin es `end_date` o
    `max_occurrences`, nunca los dos; ninguno = sin fin.
    """
    data = data or {}
    errors = {}
    amount = _validate_amount(data, errors)
    description = _validate_description(data, errors)

    category_id = data.get("category_id")
    if not isinstance(category_id, int) or isinstance(category_id, bool):
        errors["category_id"] = "Debe ser un id de categoría"

    frequency = data.get("frequency") or MONTHLY
    day_of_month = day_of_week = month_of_year = None
    if frequency not in FREQUENCIES:
        errors["frequency"] = "Debe ser 'weekly', 'monthly' o 'yearly'"
    elif frequency == WEEKLY:
        day_of_week = _int_in_range(
            data, "day_of_week", 0, 6, errors, "Debe ser un número entre 0 (lunes) y 6 (domingo)"
        )
    else:
        day_of_month = _int_in_range(
            data, "day_of_month", 1, 31, errors, "Debe ser un número entre 1 y 31"
        )
        if frequency == YEARLY:
            month_of_year = _int_in_range(
                data, "month_of_year", 1, 12, errors, "Debe ser un número entre 1 y 12"
            )
            # 2000 es bisiesto: el 29 de febrero se acepta
            if day_of_month and month_of_year:
                days = calendar.monthrange(2000, month_of_year)[1]
                if day_of_month > days:
                    errors["day_of_month"] = (
                        f"{MONTH_NAMES[month_of_year - 1].capitalize()} tiene {days} días"
                    )

    kind = data.get("kind")
    if kind not in ("expense", "income"):
        errors["kind"] = "Debe ser 'expense' o 'income'"

    active = data.get("active", True)
    if not isinstance(active, bool):
        errors["active"] = "Debe ser verdadero o falso"

    account_id = _validate_account_id(data, errors)

    start_date = _optional_date(data, "start_date", errors)
    end_date = _optional_date(data, "end_date", errors)
    max_occurrences = data.get("max_occurrences")
    if max_occurrences is not None:
        _int_in_range(
            data, "max_occurrences", 1, MAX_OCCURRENCES, errors,
            f"Debe ser un número entre 1 y {MAX_OCCURRENCES}",
        )
    if end_date and max_occurrences is not None:
        errors["end_date"] = "Elige una fecha de fin o una cantidad de repeticiones, no las dos"
    if start_date and end_date and end_date < start_date:
        errors["end_date"] = "No puede ser anterior a la fecha de inicio"

    if errors:
        raise ValidationError(errors)
    return {
        "amount": amount,
        "description": description,
        "category_id": category_id,
        "frequency": frequency,
        "day_of_month": day_of_month,
        "day_of_week": day_of_week,
        "month_of_year": month_of_year,
        "start_date": start_date,
        "end_date": end_date,
        "max_occurrences": max_occurrences,
        "kind": kind,
        "active": active,
        "account_id": account_id,
    }


def validate_category(data):
    data = data or {}
    name = (data.get("name") or "").strip()
    if not name or len(name) > 50:
        raise ValidationError({"name": "Obligatorio, máximo 50 caracteres"})
    kind = data.get("kind", "expense")
    if kind not in ("expense", "income"):
        raise ValidationError({"kind": "Debe ser 'expense' o 'income'"})
    return {"name": name, "kind": kind}


ICON_MAX_LENGTH = 16


def validate_icon(data):
    """Ícono de una categoría: un emoji (hasta 16 caracteres, por los que se arman con
    varios puntos de código, como banderas o familias), o `null`/vacío para quitarlo.
    No se aceptan caracteres ASCII: así no termina siendo un segundo nombre ("abc")."""
    raw = (data or {}).get("icon")
    if raw is None:
        return None
    if not isinstance(raw, str):
        raise ValidationError({"icon": "Debe ser un emoji, o vacío para quitarlo"})
    icon = raw.strip()
    if not icon:
        return None
    if len(icon) > ICON_MAX_LENGTH or any(ord(ch) < 128 or ch.isspace() for ch in icon):
        raise ValidationError({"icon": "Debe ser un emoji, o vacío para quitarlo"})
    return icon


def validate_budget(data):
    """Presupuesto mensual de una categoría de gasto: positivo, o `null` para quitarlo."""
    data = data or {}
    if "budget" not in data:
        raise ValidationError({"budget": "Falta el campo 'budget'"})
    raw = data.get("budget")
    if raw is None:
        return None
    try:
        budget = Decimal(str(raw))
        if not budget.is_finite() or budget <= 0:
            raise InvalidOperation
        return budget.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        raise ValidationError({"budget": "Debe ser un número mayor que 0, o vacío para quitarlo"})


def _parse_money(raw, allow_negative):
    """Decimal con 2 decimales, o None si no es un número finito válido."""
    try:
        value = Decimal(str(raw))
        if not value.is_finite() or (not allow_negative and value < 0):
            return None
        return value.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return None


def validate_account(data, partial=False, currencies=()):
    """Cuenta: nombre, tipo, moneda y saldo inicial (puede ser negativo: una tarjeta con
    deuda). `currencies`: las monedas permitidas (las de ACCOUNT_CURRENCIES más la
    principal del usuario); al crear, sin `currency` se usa la primera (la principal).

    Con `partial=True` (edición) cada campo es opcional y solo se devuelve lo que vino.
    """
    data = data or {}
    errors = {}
    result = {}

    if not partial or "name" in data:
        name = str(data.get("name") or "").strip()
        if not name or len(name) > 50:
            errors["name"] = "Obligatorio, máximo 50 caracteres"
        result["name"] = name

    if not partial or "kind" in data:
        kind = data.get("kind", "other")
        if kind not in ACCOUNT_KINDS:
            errors["kind"] = "Tipo de cuenta no válido"
        result["kind"] = kind

    if not partial or "currency" in data:
        currency = str(data.get("currency") or (currencies[0] if currencies else "")).upper()
        if currency not in currencies:
            errors["currency"] = "Moneda no disponible para cuentas"
        result["currency"] = currency

    if not partial or "initial_balance" in data:
        raw = data.get("initial_balance", 0)
        balance = None if raw is None or isinstance(raw, bool) else _parse_money(raw, True)
        if balance is None:
            errors["initial_balance"] = "Debe ser un número"
        result["initial_balance"] = balance

    if errors:
        raise ValidationError(errors)
    return result


def validate_transfer(data):
    """Transferencia entre dos cuentas distintas; la descripción es opcional. `to_amount`
    (lo que entra en la de destino) solo importa si las cuentas son de monedas distintas:
    si falta, la ruta lo calcula con la cotización del día."""
    data = data or {}
    errors = {}
    amount = _validate_amount(data, errors)
    to_amount = None
    if data.get("to_amount") not in (None, ""):
        to_errors = {}
        to_amount = _validate_amount({"amount": data.get("to_amount")}, to_errors)
        if to_errors:
            errors["to_amount"] = to_errors["amount"]

    description = str(data.get("description") or "").strip() or "Transferencia"
    if len(description) > 200:
        errors["description"] = "Máximo 200 caracteres"

    try:
        day = date.fromisoformat(data.get("date"))
    except (TypeError, ValueError):
        errors["date"] = "Formato esperado: YYYY-MM-DD"
        day = None

    from_id, to_id = data.get("from_account_id"), data.get("to_account_id")
    if not _is_id(from_id):
        errors["from_account_id"] = "Debe ser un id de cuenta"
    if not _is_id(to_id):
        errors["to_account_id"] = "Debe ser un id de cuenta"
    elif from_id == to_id:
        errors["to_account_id"] = "Tiene que ser una cuenta distinta de la de origen"

    if errors:
        raise ValidationError(errors)
    return {
        "amount": amount,
        "to_amount": to_amount,
        "description": description,
        "date": day,
        "from_account_id": from_id,
        "to_account_id": to_id,
    }


MIN_INSTALLMENTS = 2
MAX_INSTALLMENTS = 72


def validate_installment_plan(data):
    """Compra en cuotas: monto total, cantidad de cuotas (2 a 72; una sola cuota es un gasto
    normal), descripción, fecha de compra (= primera cuota), categoría y cuenta opcional."""
    data = data or {}
    errors = {}
    total = _validate_amount({"amount": data.get("total_amount")}, {})
    if total is None:
        errors["total_amount"] = "Debe ser un número mayor que 0"
    description = _validate_description(data, errors)

    try:
        first_date = date.fromisoformat(data.get("first_date"))
    except (TypeError, ValueError):
        errors["first_date"] = "Formato esperado: YYYY-MM-DD"
        first_date = None

    installments = data.get("installments")
    if not _is_id(installments) or not MIN_INSTALLMENTS <= installments <= MAX_INSTALLMENTS:
        errors["installments"] = (
            f"Debe ser un número entre {MIN_INSTALLMENTS} y {MAX_INSTALLMENTS}"
        )
    elif total is not None and total < Decimal("0.01") * installments:
        errors["total_amount"] = "Es muy poco para dividirlo en tantas cuotas"

    category_id = data.get("category_id")
    if not _is_id(category_id):
        errors["category_id"] = "Debe ser un id de categoría"
    account_id = _validate_account_id(data, errors)

    if errors:
        raise ValidationError(errors)
    return {
        "total_amount": total,
        "description": description,
        "first_date": first_date,
        "installments": installments,
        "category_id": category_id,
        "account_id": account_id,
    }


def validate_goal(data):
    """Meta de ahorro: nombre, monto objetivo (> 0), fecha objetivo opcional y cuenta
    vinculada opcional (`account_id` null = la meta suma sus propios aportes)."""
    data = data or {}
    errors = {}

    name = str(data.get("name") or "").strip()
    if not name or len(name) > 100:
        errors["name"] = "Obligatorio, máximo 100 caracteres"

    target = _validate_amount({"amount": data.get("target_amount")}, {})
    if target is None:
        errors["target_amount"] = "Debe ser un número mayor que 0"

    target_date = _optional_date(data, "target_date", errors)

    account_id = data.get("account_id")
    if account_id is not None and not _is_id(account_id):
        errors["account_id"] = "Debe ser un id de cuenta"

    if errors:
        raise ValidationError(errors)
    return {
        "name": name,
        "target_amount": target,
        "target_date": target_date,
        "account_id": account_id,
    }


def validate_contribution(data):
    """Aporte (positivo) o retiro (negativo) de una meta: monto distinto de 0, fecha y
    nota opcional. Que un retiro no deje la meta en negativo lo controla la ruta."""
    data = data or {}
    errors = {}

    raw = data.get("amount")
    amount = None if raw is None or isinstance(raw, bool) else _parse_money(raw, True)
    if amount is None or amount == 0:
        errors["amount"] = "Debe ser un número distinto de 0"

    try:
        day = date.fromisoformat(data.get("date"))
    except (TypeError, ValueError):
        errors["date"] = "Formato esperado: YYYY-MM-DD"
        day = None

    note = str(data.get("note") or "").strip() or None
    if note and len(note) > 200:
        errors["note"] = "Máximo 200 caracteres"

    if errors:
        raise ValidationError(errors)
    return {"amount": amount, "date": day, "note": note}
