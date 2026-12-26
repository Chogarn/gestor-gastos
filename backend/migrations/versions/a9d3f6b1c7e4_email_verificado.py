"""email verificado

Marca qué usuarios confirmaron su correo (ver app/verification.py). Los que ya existían se
dan por confirmados: si no, no podrían volver a entrar.

Revision ID: a9d3f6b1c7e4
Revises: f2a7c9e4b1d6
Create Date: 2026-12-23 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a9d3f6b1c7e4'
down_revision = 'f2a7c9e4b1d6'
branch_labels = None
depends_on = None


def upgrade():
    # Se agrega con "true" para las filas existentes y después el valor por defecto pasa a
    # "false" para las nuevas
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(
            sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.true())
        )
    with op.batch_alter_table("users") as batch_op:
        batch_op.alter_column(
            "email_verified",
            existing_type=sa.Boolean(),
            existing_nullable=False,
            server_default=sa.false(),
        )


def downgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("email_verified")
