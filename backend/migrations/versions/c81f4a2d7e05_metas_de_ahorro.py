"""metas de ahorro

Crea `savings_goals` (meta con monto objetivo, fecha opcional y, opcionalmente, una cuenta
cuyo saldo es lo ahorrado) y `goal_contributions` (aportes y retiros de las metas sin
cuenta). Tablas nuevas: no hay datos que rellenar.

Revision ID: c81f4a2d7e05
Revises: a6c3e9d2f418
Create Date: 2026-12-13 21:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c81f4a2d7e05'
down_revision = 'a6c3e9d2f418'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "savings_goals",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("target_amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("target_date", sa.Date(), nullable=True),
        sa.Column("account_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_savings_goals_user_id"),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], name="fk_savings_goals_account_id"
        ),
        sa.UniqueConstraint("user_id", "name", name="uq_savings_goals_user_name"),
    )
    op.create_index("ix_savings_goals_user_id", "savings_goals", ["user_id"])
    op.create_index("ix_savings_goals_account_id", "savings_goals", ["account_id"])

    op.create_table(
        "goal_contributions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("goal_id", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("note", sa.String(length=200), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(
            ["goal_id"],
            ["savings_goals.id"],
            name="fk_goal_contributions_goal_id",
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_goal_contributions_goal_id", "goal_contributions", ["goal_id"])


def downgrade():
    op.drop_index("ix_goal_contributions_goal_id", table_name="goal_contributions")
    op.drop_table("goal_contributions")
    op.drop_index("ix_savings_goals_account_id", table_name="savings_goals")
    op.drop_index("ix_savings_goals_user_id", table_name="savings_goals")
    op.drop_table("savings_goals")
