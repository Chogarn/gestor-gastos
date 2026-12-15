"""usuarios demo

Marca los usuarios temporales del modo demo (botón "Probar la demo", ver app/demo.py), que
se borran solos. Los usuarios existentes quedan como usuarios normales.

Revision ID: f2a7c9e4b1d6
Revises: b4d8e2f6a1c9
Create Date: 2026-12-15 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f2a7c9e4b1d6'
down_revision = 'b4d8e2f6a1c9'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(
            sa.Column("is_demo", sa.Boolean(), nullable=False, server_default=sa.false())
        )


def downgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("is_demo")
