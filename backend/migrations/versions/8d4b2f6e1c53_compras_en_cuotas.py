"""compras en cuotas

Crea `installment_plans` (una compra pagada en N cuotas mensuales) y añade a `expenses` el
plan y el número de cuota de los gastos que son cuotas. No hay datos que rellenar: los
gastos existentes quedan como gastos normales (las dos columnas en NULL).

Revision ID: 8d4b2f6e1c53
Revises: 4c2e8f1a9b37
Create Date: 2026-12-13 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '8d4b2f6e1c53'
down_revision = '4c2e8f1a9b37'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "installment_plans",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("description", sa.String(length=200), nullable=False),
        sa.Column("total_amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("installments", sa.Integer(), nullable=False),
        sa.Column("first_date", sa.Date(), nullable=False),
        sa.Column("category_id", sa.Integer(), nullable=False),
        sa.Column("account_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_installment_plans_user_id"),
        sa.ForeignKeyConstraint(
            ["category_id"], ["categories.id"], name="fk_installment_plans_category_id"
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], name="fk_installment_plans_account_id"
        ),
    )
    op.create_index("ix_installment_plans_user_id", "installment_plans", ["user_id"])
    op.create_index("ix_installment_plans_category_id", "installment_plans", ["category_id"])
    op.create_index("ix_installment_plans_account_id", "installment_plans", ["account_id"])

    with op.batch_alter_table("expenses") as batch_op:
        batch_op.add_column(sa.Column("installment_plan_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("installment_number", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            "fk_expenses_installment_plan_id",
            "installment_plans",
            ["installment_plan_id"],
            ["id"],
        )
        batch_op.create_index("ix_expenses_installment_plan_id", ["installment_plan_id"])
        batch_op.create_unique_constraint(
            "uq_expenses_installment_plan_number", ["installment_plan_id", "installment_number"]
        )


def downgrade():
    # Las cuotas ya generadas quedan como gastos normales (se pierde solo el vínculo)
    with op.batch_alter_table("expenses") as batch_op:
        batch_op.drop_constraint("uq_expenses_installment_plan_number", type_="unique")
        batch_op.drop_index("ix_expenses_installment_plan_id")
        batch_op.drop_constraint("fk_expenses_installment_plan_id", type_="foreignkey")
        batch_op.drop_column("installment_number")
        batch_op.drop_column("installment_plan_id")

    op.drop_index("ix_installment_plans_account_id", table_name="installment_plans")
    op.drop_index("ix_installment_plans_category_id", table_name="installment_plans")
    op.drop_index("ix_installment_plans_user_id", table_name="installment_plans")
    op.drop_table("installment_plans")
