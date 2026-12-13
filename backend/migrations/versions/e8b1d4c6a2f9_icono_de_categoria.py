"""icono de categoria

Añade `categories.icon` (un emoji opcional que acompaña al nombre) y les pone a las
categorías que ya existían con los nombres por defecto el mismo ícono que reciben los
usuarios nuevos (ver `DEFAULT_CATEGORIES` en app/seed.py). Las demás quedan sin ícono hasta
que el usuario elija uno.

Revision ID: e8b1d4c6a2f9
Revises: c81f4a2d7e05
Create Date: 2026-12-14 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e8b1d4c6a2f9'
down_revision = 'c81f4a2d7e05'
branch_labels = None
depends_on = None

# Copia fija (no se importa de app/seed.py): una migración tiene que hacer siempre lo
# mismo aunque los valores por defecto de la app cambien más adelante.
DEFAULT_ICONS = [
    ("expense", "Comida", "🍔"),
    ("expense", "Transporte", "🚌"),
    ("expense", "Hogar", "🏠"),
    ("expense", "Ocio", "🎬"),
    ("expense", "Otros", "📦"),
    ("income", "Salario", "💼"),
    ("income", "Freelance", "💻"),
    ("income", "Inversiones", "📈"),
    ("income", "Otros", "💰"),
]


def upgrade():
    with op.batch_alter_table("categories") as batch_op:
        batch_op.add_column(sa.Column("icon", sa.String(length=16), nullable=True))

    for kind, name, icon in DEFAULT_ICONS:
        op.execute(
            sa.text(
                "UPDATE categories SET icon = :icon "
                "WHERE kind = :kind AND name = :name AND icon IS NULL"
            ).bindparams(icon=icon, kind=kind, name=name)
        )


def downgrade():
    with op.batch_alter_table("categories") as batch_op:
        batch_op.drop_column("icon")
