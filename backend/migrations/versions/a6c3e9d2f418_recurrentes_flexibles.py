"""recurrentes flexibles

Las plantillas recurrentes pasan a tener frecuencia (semanal, mensual o anual), fecha de
inicio y un fin opcional (fecha o cantidad de repeticiones). Las existentes quedan como
mensuales, con `start_date` = día 1 del mes en que se crearon (desde donde ya generaban),
así que siguen generando exactamente lo mismo. `day_of_month` pasa a admitir NULL (las
semanales no lo usan).

Revision ID: a6c3e9d2f418
Revises: 8d4b2f6e1c53
Create Date: 2026-12-13 18:00:00.000000

"""
from datetime import datetime

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a6c3e9d2f418'
down_revision = '8d4b2f6e1c53'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("recurring_transactions") as batch_op:
        batch_op.add_column(
            sa.Column("frequency", sa.String(length=10), nullable=False, server_default="monthly")
        )
        batch_op.add_column(sa.Column("day_of_week", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("month_of_year", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("start_date", sa.Date(), nullable=True))
        batch_op.add_column(sa.Column("end_date", sa.Date(), nullable=True))
        batch_op.add_column(sa.Column("max_occurrences", sa.Integer(), nullable=True))
        batch_op.alter_column("day_of_month", existing_type=sa.Integer(), nullable=True)

    # Rellenar start_date en Python (portable entre SQLite y Postgres): día 1 del mes de
    # creación, que es desde donde `generate_for_template` generaba hasta ahora.
    conn = op.get_bind()
    templates = sa.table(
        "recurring_transactions",
        sa.column("id", sa.Integer()),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("start_date", sa.Date()),
    )
    for row in conn.execute(sa.select(templates.c.id, templates.c.created_at)).fetchall():
        created = row.created_at
        if isinstance(created, str):  # por si el driver de SQLite lo devuelve como texto
            created = datetime.fromisoformat(created)
        conn.execute(
            templates.update()
            .where(templates.c.id == row.id)
            .values(start_date=created.date().replace(day=1))
        )

    with op.batch_alter_table("recurring_transactions") as batch_op:
        batch_op.alter_column("start_date", existing_type=sa.Date(), nullable=False)


def downgrade():
    # Sin frecuencia, todo vuelve a ser mensual: las semanales se quedan con el día 1 (el
    # dato de qué día de la semana eran se pierde) y las anuales con su día del mes.
    op.execute("UPDATE recurring_transactions SET day_of_month = 1 WHERE day_of_month IS NULL")
    with op.batch_alter_table("recurring_transactions") as batch_op:
        batch_op.alter_column("day_of_month", existing_type=sa.Integer(), nullable=False)
        batch_op.drop_column("max_occurrences")
        batch_op.drop_column("end_date")
        batch_op.drop_column("start_date")
        batch_op.drop_column("month_of_year")
        batch_op.drop_column("day_of_week")
        batch_op.drop_column("frequency")
