from . import db
from .models import EXPENSE, INCOME, Category

# Nombre -> ícono de las categorías con que arranca cada usuario. La migración
# `e8b1d4c6a2f9` usa estos mismos íconos para las categorías que ya existían con estos nombres.
DEFAULT_CATEGORIES = {
    EXPENSE: {"Comida": "🍔", "Transporte": "🚌", "Hogar": "🏠", "Ocio": "🎬", "Otros": "📦"},
    INCOME: {"Salario": "💼", "Freelance": "💻", "Inversiones": "📈", "Otros": "💰"},
}


def seed_categories(user_id):
    """Crea las categorías por defecto del usuario que aún no tenga (no hace commit)."""
    existing = {
        (c.name, c.kind) for c in Category.query.filter_by(user_id=user_id).all()
    }
    for kind, icons in DEFAULT_CATEGORIES.items():
        for name, icon in icons.items():
            if (name, kind) not in existing:
                db.session.add(Category(user_id=user_id, name=name, kind=kind, icon=icon))
