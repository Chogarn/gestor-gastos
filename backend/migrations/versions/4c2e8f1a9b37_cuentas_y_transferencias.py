"""cuentas y transferencias

Crea `accounts` (efectivo, banco, tarjeta...) y `transfers` (movimientos de plata entre
dos cuentas, que no cuentan como gasto ni ingreso), y añade `account_id` obligatorio a
gastos, ingresos y plantillas recurrentes.

Para los datos que ya existen: cada usuario recibe una cuenta "Cuenta principal" y todos
sus movimientos y plantillas pasan a ella. Si hay datos sin dueño (`user_id` NULL, de antes
de las cuentas de usuario), también se les crea una cuenta sin dueño, que el primer usuario
que se registre reclama junto con el resto (ver `register()` en app/routes/auth.py).

Revision ID: 4c2e8f1a9b37
Revises: e3a1c5d7f902
Create Date: 2026-12-12 22:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '4c2e8f1a9b37'
down_revision = 'e3a1c5d7f902'
branch_labels = None
depends_on = None

DEFAULT_ACCOUNT_NAME = "Cuenta principal"
TABLES = ("expenses", "incomes", "recurring_transactions")
# Tablas que pueden tener filas sin dueño (todas las que tienen `user_id` nullable)
OWNED_TABLES = ("categories", "expenses", "incomes", "recurring_transactions")


def upgrade():
    op.create_table(
        "accounts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("kind", sa.String(length=10), nullable=False, server_default="other"),
        sa.Column("initial_balance", sa.Numeric(12, 2), nullable=False, server_default="0"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_accounts_user_id"),
        sa.UniqueConstraint("user_id", "name", name="uq_accounts_user_name"),
    )
    op.create_index("ix_accounts_user_id", "accounts", ["user_id"])

    op.create_table(
        "transfers",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("from_account_id", sa.Integer(), nullable=False),
        sa.Column("to_account_id", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("description", sa.String(length=200), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_transfers_user_id"),
        sa.ForeignKeyConstraint(
            ["from_account_id"], ["accounts.id"], name="fk_transfers_from_account_id"
        ),
        sa.ForeignKeyConstraint(["to_account_id"], ["accounts.id"], name="fk_transfers_to_account_id"),
    )
    op.create_index("ix_transfers_user_id", "transfers", ["user_id"])
    op.create_index("ix_transfers_from_account_id", "transfers", ["from_account_id"])
    op.create_index("ix_transfers_to_account_id", "transfers", ["to_account_id"])
    op.create_index("ix_transfers_date", "transfers", ["date"])

    # Primero nullable, para poder rellenarla; al final pasa a NOT NULL
    for table in TABLES:
        with op.batch_alter_table(table) as batch_op:
            batch_op.add_column(sa.Column("account_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key(f"fk_{table}_account_id", "accounts", ["account_id"], ["id"])
            batch_op.create_index(f"ix_{table}_account_id", ["account_id"])

    # Una cuenta por defecto para cada usuario...
    op.execute(
        sa.text(
            "INSERT INTO accounts (user_id, name, kind, initial_balance) "
            "SELECT id, :name, 'other', 0 FROM users"
        ).bindparams(name=DEFAULT_ACCOUNT_NAME)
    )
    # ...y otra sin dueño solo si hay datos sin dueño
    orphan_exists = " OR ".join(
        f"EXISTS (SELECT 1 FROM {t} WHERE user_id IS NULL)" for t in OWNED_TABLES
    )
    op.execute(
        sa.text(
            "INSERT INTO accounts (user_id, name, kind, initial_balance) "
            f"SELECT NULL, :name, 'other', 0 WHERE {orphan_exists}"
        ).bindparams(name=DEFAULT_ACCOUNT_NAME)
    )

    # Cada fila pasa a la cuenta de su dueño (o a la sin dueño). La comparación explícita
    # con IS NULL es porque `NULL = NULL` no es verdadero en SQL.
    for table in TABLES:
        op.execute(
            f"UPDATE {table} SET account_id = ("
            f"SELECT MIN(a.id) FROM accounts a WHERE a.user_id = {table}.user_id "
            f"OR (a.user_id IS NULL AND {table}.user_id IS NULL))"
        )

    for table in TABLES:
        with op.batch_alter_table(table) as batch_op:
            batch_op.alter_column("account_id", existing_type=sa.Integer(), nullable=False)


def downgrade():
    # Se pierden las cuentas, los saldos iniciales y las transferencias; los gastos e
    # ingresos se conservan.
    for table in reversed(TABLES):
        with op.batch_alter_table(table) as batch_op:
            batch_op.drop_index(f"ix_{table}_account_id")
            batch_op.drop_constraint(f"fk_{table}_account_id", type_="foreignkey")
            batch_op.drop_column("account_id")

    op.drop_index("ix_transfers_date", table_name="transfers")
    op.drop_index("ix_transfers_to_account_id", table_name="transfers")
    op.drop_index("ix_transfers_from_account_id", table_name="transfers")
    op.drop_index("ix_transfers_user_id", table_name="transfers")
    op.drop_table("transfers")
    op.drop_index("ix_accounts_user_id", table_name="accounts")
    op.drop_table("accounts")
