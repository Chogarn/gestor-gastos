from datetime import date
from decimal import Decimal

from . import db
from .schedule import MONTHLY, next_occurrence

EXPENSE = "expense"
INCOME = "income"
KINDS = (EXPENSE, INCOME)

DEFAULT_CURRENCY = "USD"

# Monedas en las que puede estar una cuenta, además de la moneda principal del usuario
# (sea cual sea). Las cotizaciones entre ellas se obtienen solas (ver app/rates.py).
ACCOUNT_CURRENCIES = ("EUR", "USD", "ARS")

# Qué dólar se usa para convertir entre pesos argentinos y dólares (nombres de
# argentinadatos.com; "bolsa" es el MEP). Se elige en el perfil.
DOLLAR_TYPES = ("blue", "oficial", "bolsa", "tarjeta")
DEFAULT_DOLLAR_TYPE = "blue"


def _amount_as_base(context):
    """Valor por defecto de `base_amount`: el mismo monto (movimiento en la moneda principal).
    Las rutas y la generación lo ponen siempre; esto cubre los inserts que no lo hacen."""
    return context.get_current_parameters()["amount"]

# Tipos de cuenta: solo cambian el ícono/agrupación en la interfaz, no cómo se calcula el
# saldo (una tarjeta de crédito es una cuenta más; su saldo negativo es lo que se debe).
ACCOUNT_KINDS = ("cash", "bank", "card", "wallet", "other")
DEFAULT_ACCOUNT_NAME = "Cuenta principal"


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(254), nullable=False, unique=True)
    name = db.Column(db.String(80))  # nombre para mostrar, opcional
    # Moneda principal (ISO 4217): en la que se suman resúmenes, presupuestos y gráficos.
    # Los movimientos de cuentas en otra moneda guardan su equivalente en esta.
    currency = db.Column(
        db.String(3), nullable=False, default=DEFAULT_CURRENCY, server_default=DEFAULT_CURRENCY
    )
    # Dólar para convertir entre pesos argentinos y dólares (ver DOLLAR_TYPES)
    dollar_rate = db.Column(
        db.String(10), nullable=False, default=DEFAULT_DOLLAR_TYPE, server_default=DEFAULT_DOLLAR_TYPE
    )
    password_hash = db.Column(db.String(255), nullable=False)
    # Va dentro de la cookie de sesión; cerrar sesión lo incrementa y así invalida las
    # cookies emitidas antes (también una robada), aunque la cookie siga firmada.
    session_version = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    # Usuario temporal del modo demo (app/demo.py): lo crea el botón "Probar la demo" con
    # datos de ejemplo y se borra al cerrar sesión o pasadas DEMO_TTL_HOURS.
    is_demo = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    # Confirmó el correo (app/verification.py). Sin confirmar no se puede iniciar sesión.
    email_verified = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    created_at = db.Column(
        db.DateTime(timezone=True), nullable=False, server_default=db.func.now()
    )

    def to_dict(self):
        return {
            "id": self.id,
            "email": self.email,
            "name": self.name,
            "currency": self.currency,
            "dollar_rate": self.dollar_rate,
            "is_demo": self.is_demo,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


# `user_id` es nullable en la base de datos solo por los datos anteriores a las
# cuentas de usuario: la primera persona que se registra los reclama. Todas las
# consultas filtran por usuario, así que los huérfanos no los ve nadie más.
class Category(db.Model):
    __tablename__ = "categories"
    __table_args__ = (
        db.UniqueConstraint("user_id", "name", "kind", name="uq_categories_user_name_kind"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    name = db.Column(db.String(50), nullable=False)
    # Las categorías de gastos y de ingresos son listas independientes
    kind = db.Column(db.String(10), nullable=False, default=EXPENSE, server_default=EXPENSE)
    # Tope mensual, solo para categorías de gasto; NULL = sin presupuesto puesto.
    budget = db.Column(db.Numeric(12, 2))
    # Emoji que acompaña al nombre en las listas y gráficos; NULL = sin ícono. Es solo
    # decorativo (no es un color: el gráfico de torta asigna los suyos por ranking).
    icon = db.Column(db.String(16))

    expenses = db.relationship("Expense", back_populates="category")
    incomes = db.relationship("Income", back_populates="category")
    recurring_transactions = db.relationship("RecurringTransaction", back_populates="category")
    installment_plans = db.relationship("InstallmentPlan", back_populates="category")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "kind": self.kind,
            "budget": str(self.budget) if self.budget is not None else None,
            "icon": self.icon,
        }


# Dónde está la plata: efectivo, cuenta del banco, tarjeta, billetera virtual... Cada gasto,
# ingreso y plantilla recurrente pertenece a una. El saldo no se guarda: se calcula como
# saldo inicial + ingresos - gastos + transferencias recibidas - enviadas (ver
# `account_balances` en routes/accounts.py). Mismo criterio de `user_id` nullable que
# Category (datos sin dueño que reclama el primer usuario).
class Account(db.Model):
    __tablename__ = "accounts"
    __table_args__ = (db.UniqueConstraint("user_id", "name", name="uq_accounts_user_name"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    name = db.Column(db.String(50), nullable=False)
    kind = db.Column(db.String(10), nullable=False, default="other", server_default="other")
    # Moneda de la cuenta: la de todos sus movimientos, su saldo inicial y su saldo
    currency = db.Column(db.String(3), nullable=False, default=DEFAULT_CURRENCY)
    # Lo que había en la cuenta antes del primer movimiento cargado en la app
    initial_balance = db.Column(db.Numeric(12, 2), nullable=False, default=0, server_default="0")
    created_at = db.Column(
        db.DateTime(timezone=True), nullable=False, server_default=db.func.now()
    )

    def to_dict(self, balance=None, base_balance=None):
        """`base_balance`: el saldo convertido a la moneda principal con la cotización de hoy
        (lo calcula la ruta; None si no hay cotización)."""
        balance = balance if balance is not None else self.initial_balance
        return {
            "id": self.id,
            "name": self.name,
            "kind": self.kind,
            "currency": self.currency,
            "initial_balance": str(self.initial_balance),
            "balance": str(balance),
            "base_balance": str(base_balance) if base_balance is not None else None,
        }


# Movimiento de plata entre dos cuentas del mismo usuario (sacar del cajero, pagar la
# tarjeta). No es un gasto ni un ingreso: no entra en el resumen ni en los presupuestos,
# solo cambia el saldo de las dos cuentas.
class Transfer(db.Model):
    __tablename__ = "transfers"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    from_account_id = db.Column(
        db.Integer, db.ForeignKey("accounts.id"), nullable=False, index=True
    )
    to_account_id = db.Column(db.Integer, db.ForeignKey("accounts.id"), nullable=False, index=True)
    # Lo que sale de la cuenta de origen, en su moneda
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    # Lo que entra en la de destino, en su moneda, si son de monedas distintas (comprar
    # dólares: salen pesos y entran dólares). NULL = entra lo mismo que sale.
    to_amount = db.Column(db.Numeric(12, 2), nullable=True)
    description = db.Column(db.String(200), nullable=False)
    date = db.Column(db.Date, nullable=False, index=True)

    from_account = db.relationship("Account", foreign_keys=[from_account_id])
    to_account = db.relationship("Account", foreign_keys=[to_account_id])

    def to_dict(self):
        return {
            "id": self.id,
            "from_account_id": self.from_account_id,
            "from_account": self.from_account.name,
            "to_account_id": self.to_account_id,
            "to_account": self.to_account.name,
            "amount": str(self.amount),
            "to_amount": str(self.to_amount if self.to_amount is not None else self.amount),
            "from_currency": self.from_account.currency,
            "to_currency": self.to_account.currency,
            "description": self.description,
            "date": self.date.isoformat(),
        }


class Income(db.Model):
    __tablename__ = "incomes"
    __table_args__ = (
        db.UniqueConstraint("recurring_id", "date", name="uq_incomes_recurring_date"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    description = db.Column(db.String(200), nullable=False)
    date = db.Column(db.Date, nullable=False, index=True)
    category_id = db.Column(
        db.Integer, db.ForeignKey("categories.id"), nullable=False, index=True
    )
    # Movimiento generado por una plantilla recurrente (ver RecurringTransaction); NULL si se
    # cargó a mano. Al borrar la plantilla (routes/recurring.py) este campo se pone en NULL
    # a propósito: el movimiento no se borra, solo se desengancha. `ondelete="SET NULL"` es
    # además una red de seguridad a nivel de Postgres (SQLite no lo aplica salvo que se pida
    # por conexión, así que no hay que depender solo de esto).
    recurring_id = db.Column(
        db.Integer, db.ForeignKey("recurring_transactions.id", ondelete="SET NULL"), index=True
    )
    account_id = db.Column(db.Integer, db.ForeignKey("accounts.id"), nullable=False, index=True)
    # `amount` está en la moneda de la cuenta; `base_amount` es su equivalente en la moneda
    # principal del usuario (amount × exchange_rate), con la cotización del día del movimiento
    # fijada al guardarlo. Resúmenes, presupuestos, gráficos y filtros suman `base_amount`.
    exchange_rate = db.Column(db.Numeric(20, 10), nullable=False, default=1, server_default="1")
    base_amount = db.Column(db.Numeric(14, 2), nullable=False, default=_amount_as_base)

    category = db.relationship("Category", back_populates="incomes")
    account = db.relationship("Account")

    def to_dict(self):
        return {
            "id": self.id,
            "amount": str(self.amount),
            "description": self.description,
            "date": self.date.isoformat(),
            "category_id": self.category_id,
            "category": self.category.name,
            "category_icon": self.category.icon,
            "recurring_id": self.recurring_id,
            "account_id": self.account_id,
            "account": self.account.name,
            "currency": self.account.currency,
            "exchange_rate": str(self.exchange_rate),
            "base_amount": str(self.base_amount),
        }


class Expense(db.Model):
    __tablename__ = "expenses"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    description = db.Column(db.String(200), nullable=False)
    date = db.Column(db.Date, nullable=False, index=True)
    category_id = db.Column(
        db.Integer, db.ForeignKey("categories.id"), nullable=False, index=True
    )
    recurring_id = db.Column(
        db.Integer, db.ForeignKey("recurring_transactions.id", ondelete="SET NULL"), index=True
    )
    account_id = db.Column(db.Integer, db.ForeignKey("accounts.id"), nullable=False, index=True)
    # `amount` está en la moneda de la cuenta; `base_amount` es su equivalente en la moneda
    # principal del usuario (amount × exchange_rate), con la cotización del día del movimiento
    # fijada al guardarlo. Resúmenes, presupuestos, gráficos y filtros suman `base_amount`.
    exchange_rate = db.Column(db.Numeric(20, 10), nullable=False, default=1, server_default="1")
    base_amount = db.Column(db.Numeric(14, 2), nullable=False, default=_amount_as_base)
    # Cuota de una compra en cuotas (ver InstallmentPlan): número de cuota, de 1 a N.
    # NULL en los gastos normales. Borrar el plan borra sus cuotas (routes/installments.py).
    installment_plan_id = db.Column(
        db.Integer, db.ForeignKey("installment_plans.id"), index=True
    )
    installment_number = db.Column(db.Integer)

    category = db.relationship("Category", back_populates="expenses")
    account = db.relationship("Account")
    installment_plan = db.relationship("InstallmentPlan")

    __table_args__ = (
        db.UniqueConstraint("recurring_id", "date", name="uq_expenses_recurring_date"),
        db.UniqueConstraint(
            "installment_plan_id",
            "installment_number",
            name="uq_expenses_installment_plan_number",
        ),
    )

    def to_dict(self):
        plan = self.installment_plan
        return {
            "id": self.id,
            "amount": str(self.amount),
            "description": self.description,
            "date": self.date.isoformat(),
            "category_id": self.category_id,
            "category": self.category.name,
            "category_icon": self.category.icon,
            "recurring_id": self.recurring_id,
            "account_id": self.account_id,
            "account": self.account.name,
            "currency": self.account.currency,
            "exchange_rate": str(self.exchange_rate),
            "base_amount": str(self.base_amount),
            "installment": (
                {"plan_id": plan.id, "number": self.installment_number, "total": plan.installments}
                if plan is not None
                else None
            ),
        }


# Compra en cuotas (típicamente con tarjeta): un monto total que se paga en N cuotas
# mensuales. Igual que las recurrentes, no hay tarea programada: `app/installments.py`
# genera cada cuota como un Expense real cuando llega su mes (al entrar a la app o al
# crear/editar el plan). Las cuotas que faltan no existen todavía como gastos: se calculan.
class InstallmentPlan(db.Model):
    __tablename__ = "installment_plans"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    description = db.Column(db.String(200), nullable=False)
    total_amount = db.Column(db.Numeric(12, 2), nullable=False)
    installments = db.Column(db.Integer, nullable=False)
    # Fecha de la compra = fecha de la primera cuota; las siguientes caen el mismo día de
    # los meses siguientes (o el último día, si el mes es más corto).
    first_date = db.Column(db.Date, nullable=False)
    category_id = db.Column(
        db.Integer, db.ForeignKey("categories.id"), nullable=False, index=True
    )
    account_id = db.Column(db.Integer, db.ForeignKey("accounts.id"), nullable=False, index=True)
    created_at = db.Column(
        db.DateTime(timezone=True), nullable=False, server_default=db.func.now()
    )

    category = db.relationship("Category", back_populates="installment_plans")
    account = db.relationship("Account")

    def to_dict(self, generated=0):
        """`generated`: cuántas cuotas ya existen como gastos (lo calcula la ruta)."""
        from .installments import installment_amounts, installment_date

        amounts = installment_amounts(self.total_amount, self.installments)
        pending = self.installments - generated
        return {
            "id": self.id,
            "description": self.description,
            "total_amount": str(self.total_amount),
            "installments": self.installments,
            "installment_amount": str(amounts[-1]),
            "first_date": self.first_date.isoformat(),
            "category_id": self.category_id,
            "category": self.category.name,
            "category_icon": self.category.icon,
            "account_id": self.account_id,
            "account": self.account.name,
            "currency": self.account.currency,
            "generated": generated,
            "pending": pending,
            "pending_amount": str(sum(amounts[generated:], Decimal("0"))),
            "next_date": (
                installment_date(self.first_date, generated + 1).isoformat() if pending else None
            ),
        }


# Plantilla de gasto o ingreso que se repite todos los meses. `_generate_for_template`
# (backend/app/recurring.py) la usa para crear los movimientos reales (Expense/Income).
class RecurringTransaction(db.Model):
    __tablename__ = "recurring_transactions"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    kind = db.Column(db.String(10), nullable=False, default=EXPENSE, server_default=EXPENSE)
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    description = db.Column(db.String(200), nullable=False)
    category_id = db.Column(
        db.Integer, db.ForeignKey("categories.id"), nullable=False, index=True
    )
    # "weekly" / "monthly" / "yearly" (ver app/schedule.py, que calcula las fechas)
    frequency = db.Column(
        db.String(10), nullable=False, default=MONTHLY, server_default=MONTHLY
    )
    # 1-31, para mensuales y anuales (NULL en semanales): si el mes no tiene ese día, se
    # genera en el último día del mes.
    day_of_month = db.Column(db.Integer, nullable=True)
    # 0 (lunes) a 6 (domingo), solo semanales
    day_of_week = db.Column(db.Integer, nullable=True)
    # 1-12, solo anuales
    month_of_year = db.Column(db.Integer, nullable=True)
    # Desde cuándo genera (inclusive). Las plantillas anteriores a este campo quedaron con el
    # día 1 del mes en que se crearon, que es desde donde generaban.
    start_date = db.Column(db.Date, nullable=False)
    # Fin opcional: una fecha (inclusive) o una cantidad de repeticiones, nunca las dos.
    end_date = db.Column(db.Date, nullable=True)
    max_occurrences = db.Column(db.Integer, nullable=True)
    active = db.Column(db.Boolean, nullable=False, default=True, server_default="true")
    # Cuenta en la que se cargan los movimientos que genera
    account_id = db.Column(db.Integer, db.ForeignKey("accounts.id"), nullable=False, index=True)
    created_at = db.Column(
        db.DateTime(timezone=True), nullable=False, server_default=db.func.now()
    )

    category = db.relationship("Category", back_populates="recurring_transactions")
    account = db.relationship("Account")

    def to_dict(self, today=None):
        next_date = next_occurrence(self, today or date.today())
        return {
            "id": self.id,
            "kind": self.kind,
            "amount": str(self.amount),
            "description": self.description,
            "category_id": self.category_id,
            "category": self.category.name,
            "category_icon": self.category.icon,
            "frequency": self.frequency,
            "day_of_month": self.day_of_month,
            "day_of_week": self.day_of_week,
            "month_of_year": self.month_of_year,
            "start_date": self.start_date.isoformat(),
            "end_date": self.end_date.isoformat() if self.end_date else None,
            "max_occurrences": self.max_occurrences,
            "active": self.active,
            "account_id": self.account_id,
            "account": self.account.name,
            "currency": self.account.currency,
            # Próxima fecha desde hoy (aunque esté pausada); None = ya no le quedan
            "next_date": next_date.isoformat() if next_date else None,
            "finished": next_date is None,
        }


# Meta de ahorro ("Vacaciones: 500.000 para marzo"). Lo ahorrado sale de dos lugares:
# - sin cuenta vinculada: la suma de sus aportes (GoalContribution). Es plata "apartada" de
#   forma virtual: no mueve saldos ni cuenta como gasto (como las transferencias).
# - con `account_id`: el saldo de esa cuenta (para quien ya guarda los ahorros en una cuenta
#   aparte). En ese modo no se cargan aportes: la API los rechaza.
class SavingsGoal(db.Model):
    __tablename__ = "savings_goals"
    __table_args__ = (db.UniqueConstraint("user_id", "name", name="uq_savings_goals_user_name"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)
    target_amount = db.Column(db.Numeric(12, 2), nullable=False)
    # Fecha para la que se quiere juntar (opcional): con ella se calcula cuánto por mes
    target_date = db.Column(db.Date, nullable=True)
    account_id = db.Column(db.Integer, db.ForeignKey("accounts.id"), nullable=True, index=True)
    created_at = db.Column(
        db.DateTime(timezone=True), nullable=False, server_default=db.func.now()
    )

    account = db.relationship("Account")

    def to_dict(self, saved, today=None, currency=None):
        """`saved`: lo ahorrado (suma de aportes o saldo de la cuenta; lo calcula la ruta).
        Un saldo negativo de la cuenta cuenta como 0 para el progreso. `currency`: la de la
        meta, que es la de la cuenta vinculada o, sin cuenta, la moneda principal."""
        today = today or date.today()
        cents = Decimal("0.01")
        saved = Decimal(saved).quantize(cents)
        progress_base = max(saved, Decimal("0"))
        remaining = max(self.target_amount - progress_base, Decimal("0")).quantize(cents)
        completed = remaining == 0
        overdue = bool(self.target_date and self.target_date < today and not completed)

        # Meses que quedan contando el de la fecha objetivo pero no el actual (en diciembre,
        # para marzo: enero, febrero y marzo = 3); como mínimo 1, si la fecha es este mes.
        monthly_needed = None
        if self.target_date and not completed and not overdue:
            months = (self.target_date.year - today.year) * 12 + (
                self.target_date.month - today.month
            )
            monthly_needed = (remaining / max(months, 1)).quantize(cents)

        return {
            "id": self.id,
            "name": self.name,
            "target_amount": str(self.target_amount),
            "target_date": self.target_date.isoformat() if self.target_date else None,
            "account_id": self.account_id,
            "account": self.account.name if self.account else None,
            "currency": self.account.currency if self.account else currency,
            "saved": str(saved),
            "remaining": str(remaining),
            # 0 a 100, entero (redondeado hacia abajo: no muestra 100% si falta un centavo)
            "progress": int(progress_base * 100 // self.target_amount) if not completed else 100,
            "completed": completed,
            "overdue": overdue,
            "monthly_needed": str(monthly_needed) if monthly_needed is not None else None,
        }


# Aporte (monto positivo) o retiro (negativo) de una meta sin cuenta vinculada.
class GoalContribution(db.Model):
    __tablename__ = "goal_contributions"

    id = db.Column(db.Integer, primary_key=True)
    goal_id = db.Column(
        db.Integer,
        db.ForeignKey("savings_goals.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    date = db.Column(db.Date, nullable=False)
    note = db.Column(db.String(200), nullable=True)

    def to_dict(self):
        return {
            "id": self.id,
            "goal_id": self.goal_id,
            "amount": str(self.amount),
            "date": self.date.isoformat(),
            "note": self.note,
        }


# Cotización cacheada: 1 `base` = `rate` `quote` el día `day`, según `source`
# ("argentinadatos:blue", "frankfurter"...). La llena app/rates.py la primera vez que pide
# una cotización, para no volver a pedirla a la API (y tener una de respaldo si no responde).
class ExchangeRate(db.Model):
    __tablename__ = "exchange_rates"
    __table_args__ = (
        db.UniqueConstraint("day", "base", "quote", "source", name="uq_exchange_rates_key"),
    )

    id = db.Column(db.Integer, primary_key=True)
    day = db.Column(db.Date, nullable=False, index=True)
    base = db.Column(db.String(3), nullable=False)
    quote = db.Column(db.String(3), nullable=False)
    source = db.Column(db.String(30), nullable=False)
    rate = db.Column(db.Numeric(20, 10), nullable=False)


# Contador de intentos de una ventana de tiempo (login, correos...). Lo maneja
# app/rate_limits.py; `key` es una huella, no el email ni la IP. Las filas vencidas se borran solas.
class RateLimit(db.Model):
    __tablename__ = "rate_limits"

    key = db.Column(db.String(64), primary_key=True)
    count = db.Column(db.Integer, nullable=False)
    expires_at = db.Column(db.Double, nullable=False, index=True)  # segundos, como time.time()
