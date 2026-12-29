"""Importar el resumen de un banco: qué hacer con cada movimiento del archivo.

`review()` recibe los movimientos leídos (app/statements.py) y le agrega a cada uno lo que la
persona revisa antes de guardar: el comercio (para agruparlos), la categoría sugerida y si
parece repetido o un pago entre sus propias cuentas. `save()` guarda los ya revisados, todos o
ninguno. Entre las dos no se guarda nada en el servidor: ni el archivo ni la lista.
"""

import re
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from flask import g

from . import db
from .auth import current_user_id
from .models import EXPENSE, INCOME, Account, Category, Expense, Income, Transfer
from .quotas import QUOTAS, QuotaExceeded, remaining
from .rates import get_rate, movement_rate, preload_rates, to_base
from .schemas import ValidationError, validate_transaction
from .statements import MAX_AMOUNT, MAX_MOVEMENTS, plain
from .suggest import best_category, category_history

MODELS = {EXPENSE: Expense, INCOME: Income}
TRANSFER = "transfer"

# --- Comercio ---

# Lo que los bancos ponen delante del nombre ("COMPRA TARJ. 1234 MERCADONA")
NOISE = frozenset(
    "compra compras consumo pago pagos con en de del la el a por tarjeta tarj tjta tj debito "
    "credito visa mastercard contactless recibo cargo operacion num nro no n automatico deb aut"
    .split()
)
# Primera palabra que no dice nada del comercio: compartirla no alcanza para copiar la categoría
GENERIC = frozenset(
    "transferencia transf bizum pago recibo ingreso abono traspaso cajero comision impuesto "
    "supermercado restaurante bar farmacia cuota mercadopago merpago paypal".split()
)


def merchant(description):
    """(clave, nombre para mostrar): sin números de operación ni de tarjeta ni lo que el banco
    pone delante, así "COMPRA TARJ. 1234 MERCADONA" y "Mercadona 0482" son el mismo comercio."""
    words = []
    for word in description.split():
        clean = plain(word)
        if not clean or any(c.isdigit() for c in clean) or re.fullmatch(r"x{2,}", clean):
            continue
        words.append((clean, word.strip(".,;:*-/")))
    start = next((i for i, (clean, _) in enumerate(words) if clean not in NOISE), 0)
    words = words[start:]
    if not words:
        return plain(description) or description, description
    label = " ".join(word for _, word in words)
    if label.isupper():
        label = " ".join(word.capitalize() for word in label.split())
    return " ".join(clean for clean, _ in words), label


# --- Categoría ---

# Para quien recién empieza y no tiene historial. Solo si conserva esas categorías por defecto.
KEYWORDS = {
    EXPENSE: {
        "Comida": "uber eats|supermercado|supermercados|mercadona|carrefour|lidl|aldi|eroski|"
        "alcampo|consum|coto|jumbo|restaurante|burger|mcdonalds|mcdonald|glovo|just eat|"
        "pedidosya|rappi|panaderia|cafeteria|fruteria|carniceria|verduleria",
        "Transporte": "metro|renfe|uber|cabify|taxi|gasolinera|repsol|cepsa|ypf|shell|parking|"
        "peaje|autobus|emt|tmb|sube",
        "Hogar": "alquiler|iberdrola|endesa|naturgy|edenor|edesur|metrogas|expensas|ikea|"
        "leroy merlin|vodafone|movistar|ferreteria",
        "Ocio": "netflix|spotify|hbo|disney|cine|cines|steam|playstation|prime video|teatro",
    },
    INCOME: {"Salario": "nomina|sueldo|salario|haberes"},
}


class CategorySuggester:
    """Categoría de cada comercio según lo que la persona ya cargó y, si no hay nada parecido,
    según palabras conocidas."""

    def __init__(self):
        self.history = {
            kind: [(merchant(text)[0], cid) for text, cid in category_history(model, kind)]
            for kind, model in MODELS.items()
        }
        by_name = {
            (c.kind, c.name): c.id for c in Category.query.filter_by(user_id=current_user_id())
        }
        self.keywords = {
            kind: [
                (re.compile(rf"\b(?:{words})\b"), by_name[kind, name])
                for name, words in names.items()
                if (kind, name) in by_name
            ]
            for kind, names in KEYWORDS.items()
        }
        self.cache = {}

    def suggest(self, kind, key):
        if (kind, key) not in self.cache:
            self.cache[kind, key] = self._suggest(kind, key)
        return self.cache[kind, key]

    def _suggest(self, kind, key):
        words = key.split()
        # "Bizum" a secas puede ser cualquier cosa: ni siquiera una igual anterior sirve
        if len(words) == 1 and key in GENERIC and key not in ("supermercado", "restaurante"):
            return None
        levels = (1, 2) if not words or words[0] in GENERIC else (1, 2, 3)
        if found := best_category(key, self.history[kind], levels):
            return found
        return next((cid for pattern, cid in self.keywords[kind] if pattern.search(key)), None)


# --- Repetidos ---

# Días de diferencia entre la fecha del banco y la que ya está cargada. Los generados
# (recurrentes, cuotas) tienen la fecha prevista, que puede no ser la del cobro.
DAYS_APART = 3
DAYS_APART_GENERATED = 10


def find_duplicates(movements, account_id):
    """{posición: movimiento ya cargado} con la misma cuenta, monto y sentido y una fecha
    cercana. Cada uno ya cargado se empareja con uno solo del archivo, empezando por las fechas
    más parecidas: cinco viajes iguales con dos ya cargados dan dos repetidos, no cinco."""
    if not movements:
        return {}
    first = min(m["date"] for m in movements) - timedelta(days=DAYS_APART_GENERATED)
    last = max(m["date"] for m in movements) + timedelta(days=DAYS_APART_GENERATED)
    user_id = current_user_id()

    existing = defaultdict(list)
    for kind, model in MODELS.items():
        for row in model.query.filter(
            model.user_id == user_id,
            model.account_id == account_id,
            model.date.between(first, last),
        ):
            generated = row.recurring_id or getattr(row, "installment_plan_id", None)
            existing[kind, row.amount].append((row, "generated" if generated else "manual"))
    for row in Transfer.query.filter(
        Transfer.user_id == user_id,
        (Transfer.from_account_id == account_id) | (Transfer.to_account_id == account_id),
        Transfer.date.between(first, last),
    ):
        if row.from_account_id == account_id:
            existing[EXPENSE, row.amount].append((row, TRANSFER))
        else:
            arrived = row.to_amount if row.to_amount is not None else row.amount
            existing[INCOME, arrived].append((row, TRANSFER))

    pairs = []
    for position, movement in enumerate(movements):
        for row, source in existing.get((movement["kind"], movement["amount"]), ()):
            apart = abs((row.date - movement["date"]).days)
            if apart <= (DAYS_APART_GENERATED if source == "generated" else DAYS_APART):
                pairs.append((apart, position, source, row.id, row))
    found, used = {}, set()
    for _, position, source, row_id, row in sorted(pairs, key=lambda pair: pair[:4]):
        key = (type(row), row_id)
        if position not in found and key not in used:
            used.add(key)
            found[position] = {
                "description": row.description,
                "date": row.date.isoformat(),
                "source": source,
            }
    return found


# --- Pagos entre las propias cuentas ---

CARD_PAYMENT = re.compile(
    r"\b(?:pago|liquidacion|recibo)(?: (?:de|del|la|su|tu|resumen|mensual))*"
    r" (?:tarjeta|visa|mastercard|amex)\b|\bsu pago\b|\bpago recibido\b"
)
CASH = re.compile(r"\bcajero\b|\b(?:retirada|retiro|extraccion|reintegro)\b.*\b(?:efectivo|atm)\b")
OWN = re.compile(r"\btraspaso\b|\b(?:cuentas? propias?|entre cuentas|transferencia interna)\b")
MOVES_MONEY = re.compile(r"\b(?:transferencia|transf|traspaso|pago|envio)\b")


def guess_transfer(description, account, others):
    """(parece un pago entre cuentas propias, id de la otra cuenta o None)."""
    text = plain(description)
    if MOVES_MONEY.search(text):
        for other in others:
            name = plain(other.name)
            if len(name) >= 4 and re.search(rf"\b{re.escape(name)}\b", text):
                return True, other.id
    if CARD_PAYMENT.search(text):
        if account.kind == "card":
            target = next((o for o in others if o.kind == "bank"), None)
        else:
            target = next((o for o in others if o.kind == "card"), None)
        return True, target.id if target else None
    if CASH.search(text):
        # Sin una cuenta de efectivo, sacar plata del cajero es un gasto como cualquier otro
        target = next((o for o in others if o.kind == "cash"), None)
        return target is not None, target.id if target else None
    if OWN.search(text):
        return True, others[0].id if len(others) == 1 else None
    return False, None


def review(movements, account):
    """Los movimientos del archivo, listos para mostrar (dicts para JSON)."""
    others = (
        Account.query.filter(Account.user_id == current_user_id(), Account.id != account.id)
        .order_by(Account.id)
        .all()
    )
    suggester = CategorySuggester()
    duplicates = find_duplicates(movements, account.id)
    rows = []
    for position, movement in enumerate(movements):
        key, label = merchant(movement["description"])
        is_transfer, other_id = guess_transfer(movement["description"], account, others)
        rows.append(
            {
                "date": movement["date"].isoformat(),
                "description": movement["description"],
                "amount": str(movement["amount"]),
                "kind": movement["kind"],
                "merchant_key": key,
                "merchant": label,
                "category_id": suggester.suggest(movement["kind"], key),
                "duplicate": duplicates.get(position),
                "transfer": is_transfer,
                "other_account_id": other_id,
            }
        )
    return rows


# --- Guardar ---


def _bad_row(position, errors):
    """El error dice qué movimiento es: la lista puede tener cientos."""
    return ValidationError({"rows": f"Movimiento {position + 1}: {'. '.join(errors.values())}"})


def save(account, items):
    """Guarda los movimientos revisados (sin commit). Devuelve las filas creadas por tipo.

    Cada uno trae `kind` ("expense"/"income", el sentido), `date`, `description`, `amount` y
    `category_id`, o `other_account_id` en lugar de la categoría si es entre cuentas propias.
    """
    if not isinstance(items, list) or not 1 <= len(items) <= MAX_MOVEMENTS:
        raise ValidationError({"rows": f"Elige entre 1 y {MAX_MOVEMENTS} movimientos"})
    user = g.user
    categories = {(c.kind, c.id) for c in Category.query.filter_by(user_id=user.id)}
    others = {a.id: a for a in Account.query.filter_by(user_id=user.id) if a.id != account.id}

    clean = []
    for position, item in enumerate(items):
        if not isinstance(item, dict) or item.get("kind") not in MODELS:
            raise _bad_row(position, {"kind": "No se entiende"})
        if not isinstance(item.get("description"), str):
            raise _bad_row(position, {"description": "Falta la descripción"})
        other_id = item.get("other_account_id")
        is_transfer = other_id is not None
        try:
            # Una transferencia no lleva categoría: el 0 solo pasa la validación común
            fields = validate_transaction({**item, "category_id": 0} if is_transfer else item)
        except ValidationError as err:
            raise _bad_row(position, err.errors) from err
        if fields["amount"] > MAX_AMOUNT:
            raise _bad_row(position, {"amount": "El monto es demasiado grande"})
        if is_transfer and (type(other_id) is not int or other_id not in others):
            raise _bad_row(position, {"account": "La cuenta no existe"})
        if not is_transfer and (item["kind"], fields["category_id"]) not in categories:
            raise _bad_row(position, {"category": "La categoría no existe"})
        clean.append((item["kind"], fields, others.get(other_id) if is_transfer else None))

    counts = {
        Expense: sum(kind == EXPENSE and other is None for kind, _, other in clean),
        Income: sum(kind == INCOME and other is None for kind, _, other in clean),
        Transfer: sum(other is not None for _, _, other in clean),
    }
    for model, count in counts.items():
        if count and count > remaining(model, user.id):
            raise QuotaExceeded(*QUOTAS[model])

    # Las monedas que haga falta convertir, con un solo pedido por moneda
    pairs = {(account.currency, other.currency if other else user.currency) for *_, other in clean}
    foreign = {currency for pair in pairs if pair[0] != pair[1] for currency in pair}
    if foreign:
        preload_rates({fields["date"] for _, fields, _ in clean}, foreign, user.dollar_rate)

    created = {EXPENSE: [], INCOME: [], TRANSFER: []}
    for position, (kind, fields, other) in enumerate(clean):
        if other is not None:
            row = _transfer(kind, fields, account, other)
        else:
            rate = movement_rate(fields["date"], account, user)
            row = rate and MODELS[kind](
                user_id=user.id,
                amount=fields["amount"],
                exchange_rate=rate,
                base_amount=to_base(fields["amount"], rate),
                description=fields["description"],
                date=fields["date"],
                category_id=fields["category_id"],
                account_id=account.id,
            )
        if not row:
            raise _bad_row(position, {"rate": "No se pudo obtener la cotización de ese día"})
        created[TRANSFER if other is not None else kind].append(row)
    for rows in created.values():
        db.session.add_all(rows)
    db.session.flush()
    return created


def _transfer(kind, fields, account, other):
    """El monto del archivo es el de `account`; el de la otra cuenta, si es de otra moneda, sale
    de la cotización del día. None si no hay."""
    amount, converted = fields["amount"], None
    if other.currency != account.currency:
        rate = get_rate(fields["date"], account.currency, other.currency, g.user.dollar_rate)
        converted = to_base(amount, rate) if rate else Decimal(0)
        if converted <= 0:
            return None
    outgoing = kind == EXPENSE
    return Transfer(
        user_id=g.user.id,
        from_account_id=account.id if outgoing else other.id,
        to_account_id=other.id if outgoing else account.id,
        amount=amount if outgoing or converted is None else converted,
        to_amount=None if converted is None else (converted if outgoing else amount),
        description=fields["description"],
        date=fields["date"],
    )


def undo(ids):
    """Borra lo que creó una importación (sin commit). `ids`: {tipo: [ids]}, tal como los
    devolvió al guardar. Solo toca filas del usuario, y nunca recurrentes ni cuotas."""
    deleted = 0
    for kind, model in ((EXPENSE, Expense), (INCOME, Income), (TRANSFER, Transfer)):
        wanted = ids.get(kind) or []
        if (
            not isinstance(wanted, list)
            or len(wanted) > MAX_MOVEMENTS
            or not all(type(i) is int and 0 < i < 2**31 for i in wanted)
        ):
            raise ValidationError({"rows": "No se entiende qué deshacer"})
        if not wanted:
            continue
        query = model.query.filter(model.user_id == current_user_id(), model.id.in_(wanted))
        if model is not Transfer:
            query = query.filter(model.recurring_id.is_(None))
        if model is Expense:
            query = query.filter(Expense.installment_plan_id.is_(None))
        deleted += query.delete(synchronize_session=False)
    return deleted
