"""Sugerir la categoría de un gasto o ingreso nuevo según su descripción.

Mira solo el historial del usuario actual y solo movimientos del mismo tipo (un gasto
nunca propone una categoría de ingreso). La comparación se hace en Python y no en SQL
para ignorar mayúsculas **y tildes** igual en Postgres y en SQLite (los tests): "cafe"
encuentra "Café". Por niveles, quedándose con el primero que encuentre algo:

1. descripción idéntica ("supermercado" → "Supermercado");
2. descripción que empieza con lo escrito, desde 3 letras ("super" → "Supermercado Coto");
3. misma primera palabra, de 3 letras o más ("Supermercado Día" → "Supermercado Coto").

Dentro del nivel gana la categoría más usada y, si empatan, la usada más recientemente.
"""

import unicodedata
from collections import Counter

from .auth import current_user_id
from .models import Category

# Cuántos movimientos recientes se miran: alcanza para los hábitos actuales y acota el costo
HISTORY_LIMIT = 500
MIN_PREFIX = 3
MAX_DESCRIPTION = 200


def normalize(text):
    """Minúsculas, sin tildes y con los espacios juntados: la forma en que se comparan."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    without_marks = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return " ".join(without_marks.split())


def _first_word(text):
    return text.split(" ", 1)[0]


def _matches(typed, description, level):
    if level == 1:
        return description == typed
    if level == 2:
        return len(typed) >= MIN_PREFIX and description.startswith(typed)
    word = _first_word(typed)
    return len(word) >= MIN_PREFIX and _first_word(description) == word


def suggest_category(model, kind, description):
    """Id de la categoría sugerida para `description` entre los `model` (Expense o
    Income) del usuario actual, o None si no hay nada parecido."""
    typed = normalize(description or "")
    if not typed:
        return None

    return best_category(
        typed, [(normalize(desc), cid) for desc, cid in category_history(model, kind)]
    )


def category_history(model, kind):
    """[(descripción, category_id)] de los últimos movimientos del usuario actual."""
    # El join con Category (del mismo usuario y tipo) es por si quedara alguna fila
    # inconsistente: nunca se sugiere una categoría ajena o del otro tipo
    return (
        model.query.join(Category, model.category_id == Category.id)
        .filter(
            model.user_id == current_user_id(),
            Category.user_id == current_user_id(),
            Category.kind == kind,
        )
        .order_by(model.date.desc(), model.id.desc())
        .with_entities(model.description, model.category_id)
        .limit(HISTORY_LIMIT)
        .all()
    )


def best_category(typed, history, levels=(1, 2, 3)):
    """La categoría de `history` ([(descripción normalizada, id)], lo más nuevo primero) que
    mejor va con `typed`, o None. También la usa la importación (app/importing.py)."""
    for level in levels:
        counts = Counter()
        recency = {}  # posición de la fila más reciente de cada categoría (menor = más nueva)
        for position, (desc, category_id) in enumerate(history):
            if _matches(typed, desc, level):
                counts[category_id] += 1
                recency.setdefault(category_id, position)
        if counts:
            return max(counts, key=lambda cid: (counts[cid], -recency[cid]))
    return None
