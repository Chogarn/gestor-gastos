"""multimoneda

Cuentas en distintas monedas, con conversión a la moneda principal del usuario:

- `users.dollar_rate`: qué dólar se usa para los pesos argentinos (por defecto el blue).
- `accounts.currency`: la moneda de cada cuenta. Las que ya existían quedan en la moneda
  del usuario (era la única: todos sus montos estaban en ella); las que no tienen dueño, en
  USD (el valor por defecto de `users.currency`).
- `expenses`/`incomes`: `exchange_rate` (1 para lo que ya existía) y `base_amount` (el
  monto en la moneda principal; para lo que ya existía, el mismo `amount`).
- `transfers.to_amount`: lo que entra en la cuenta de destino si es de otra moneda.
- `exchange_rates`: caché de cotizaciones (ver app/rates.py).

Revision ID: b4d8e2f6a1c9
Revises: e8b1d4c6a2f9
Create Date: 2026-12-13 18:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b4d8e2f6a1c9'
down_revision = 'e8b1d4c6a2f9'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(
            sa.Column("dollar_rate", sa.String(length=10), nullable=False, server_default="blue")
        )

    with op.batch_alter_table("accounts") as batch_op:
        batch_op.add_column(sa.Column("currency", sa.String(length=3), nullable=True))
    op.execute(
        "UPDATE accounts SET currency = "
        "(SELECT users.currency FROM users WHERE users.id = accounts.user_id)"
    )
    op.execute("UPDATE accounts SET currency = 'USD' WHERE currency IS NULL")
    with op.batch_alter_table("accounts") as batch_op:
        batch_op.alter_column("currency", existing_type=sa.String(length=3), nullable=False)

    for table in ("expenses", "incomes"):
        with op.batch_alter_table(table) as batch_op:
            batch_op.add_column(
                sa.Column(
                    "exchange_rate",
                    sa.Numeric(precision=20, scale=10),
                    nullable=False,
                    server_default="1",
                )
            )
            batch_op.add_column(
                sa.Column("base_amount", sa.Numeric(precision=14, scale=2), nullable=True)
            )
        op.execute(f"UPDATE {table} SET base_amount = amount")
        with op.batch_alter_table(table) as batch_op:
            batch_op.alter_column(
                "base_amount", existing_type=sa.Numeric(precision=14, scale=2), nullable=False
            )

    with op.batch_alter_table("transfers") as batch_op:
        batch_op.add_column(
            sa.Column("to_amount", sa.Numeric(precision=12, scale=2), nullable=True)
        )

    op.create_table(
        "exchange_rates",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("base", sa.String(length=3), nullable=False),
        sa.Column("quote", sa.String(length=3), nullable=False),
        sa.Column("source", sa.String(length=30), nullable=False),
        sa.Column("rate", sa.Numeric(precision=20, scale=10), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_exchange_rates"),
        sa.UniqueConstraint("day", "base", "quote", "source", name="uq_exchange_rates_key"),
    )
    op.create_index("ix_exchange_rates_day", "exchange_rates", ["day"])


def downgrade():
    op.drop_index("ix_exchange_rates_day", table_name="exchange_rates")
    op.drop_table("exchange_rates")

    with op.batch_alter_table("transfers") as batch_op:
        batch_op.drop_column("to_amount")

    for table in ("incomes", "expenses"):
        with op.batch_alter_table(table) as batch_op:
            batch_op.drop_column("base_amount")
            batch_op.drop_column("exchange_rate")

    with op.batch_alter_table("accounts") as batch_op:
        batch_op.drop_column("currency")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("dollar_rate")
