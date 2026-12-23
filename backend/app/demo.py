"""Modo demo: usuarios temporales con datos de ejemplo, para mostrar la app sin registrarse.

Con DEMO_MODE=true el botón "Probar la demo" llama a `POST /api/auth/demo`
(routes/auth.py), que crea un usuario nuevo con unos 6 meses de movimientos, presupuestos,
recurrentes, cuentas, una compra en cuotas y metas, y le abre la sesión. Cada visitante
tiene su propia copia, así que nadie le desarma la demo a otro.

Los usuarios demo se borran solos, sin ninguna tarea programada (igual que las
recurrentes): al cerrar sesión, y los que pasaron DEMO_TTL_HOURS cada vez que alguien crea
una demo nueva. `flask limpiar-demos` hace lo mismo a mano.

Los datos se cargan directamente en la base (no por la API como `scripts/datos_demo.py`)
para que el botón responda al instante; todo en la moneda principal, así que no hace falta
pedir cotizaciones a internet.
"""

import random
import secrets
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from werkzeug.security import generate_password_hash

from . import db
from .accounts import seed_account
from .installments import generate_for_plan
from .models import (
    EXPENSE,
    INCOME,
    Account,
    Category,
    Expense,
    GoalContribution,
    Income,
    InstallmentPlan,
    RecurringTransaction,
    SavingsGoal,
    Transfer,
    User,
)
from .recurring import generate_for_template
from .seed import seed_categories

# El dominio .invalid está reservado (RFC 2606): ningún email real puede chocar con estos
DEMO_EMAIL_DOMAIN = "demo.invalid"

# Gastos variables: (categoría, descripciones posibles, rango de monto, veces por mes)
GASTOS = [
    ("Comida", ["Supermercado", "Verdulería", "Panadería", "Cena afuera", "Almuerzo"], (8, 85), 12),
    ("Transporte", ["Combustible", "Taxi", "Estacionamiento", "Recarga transporte"], (5, 60), 6),
    ("Hogar", ["Ferretería", "Artículos de limpieza", "Luz", "Gas", "Internet"], (15, 90), 4),
    ("Ocio", ["Cine", "Libro", "Salida con amigos", "Concierto", "Videojuego"], (10, 70), 4),
    ("Otros", ["Farmacia", "Regalo", "Peluquería", "Ropa"], (10, 80), 3),
]
INGRESOS_EXTRA = [
    ("Freelance", ["Proyecto web", "Consultoría", "Diseño de landing"], (150, 600), 1),
    ("Inversiones", ["Dividendos", "Intereses plazo fijo"], (20, 90), 1),
]
RECURRENTES = [
    (INCOME, "Salario", "Sueldo", 2400, 1),
    (EXPENSE, "Hogar", "Alquiler", 850, 5),
    (EXPENSE, "Ocio", "Streaming", Decimal("12.99"), 12),
    (EXPENSE, "Otros", "Gimnasio", 35, 3),
]
PRESUPUESTOS = {"Comida": 550, "Transporte": 180, "Ocio": 150, "Otros": 120}
MESES = 6
# Cuentas además de "Cuenta principal" (que recibe los movimientos): nombre, tipo, saldo inicial
CUENTAS = [("Banco", "bank", 3000), ("Visa", "card", -450), ("Billetera virtual", "wallet", 120)]


def _month_start(today, months_back):
    total = today.year * 12 + today.month - 1 - months_back
    return date(total // 12, total % 12 + 1, 1)


def _last_usable_day(start, today):
    """Último día del mes de `start`, sin pasar de hoy."""
    if (start.year, start.month) == (today.year, today.month):
        return today.day
    return (_month_start(start, -1) - timedelta(days=1)).day


def create_demo_user(today=None):
    """Crea un usuario demo con sus datos de ejemplo y hace commit. `today`: para tests."""
    today = today or date.today()
    rng = random.Random(2026)  # todas las demos muestran los mismos datos

    user = User(
        email=f"demo-{secrets.token_hex(8)}@{DEMO_EMAIL_DOMAIN}",
        name="Usuario Demo",
        # Nadie conoce la contraseña: solo se entra con la sesión que abre el botón
        password_hash=generate_password_hash(secrets.token_urlsafe(32)),
        is_demo=True,
        email_verified=True,
    )
    db.session.add(user)
    db.session.flush()
    seed_categories(user.id)
    seed_account(user.id)
    db.session.flush()

    categories = {(c.kind, c.name): c for c in Category.query.filter_by(user_id=user.id)}
    main = Account.query.filter_by(user_id=user.id).one()

    def movement(kind, category, description, amount, day):
        model = Expense if kind == EXPENSE else Income
        amount = Decimal(amount).quantize(Decimal("0.01"))
        db.session.add(
            model(
                user_id=user.id,
                amount=amount,
                base_amount=amount,
                description=description,
                date=day,
                category_id=categories[(kind, category)].id,
                account_id=main.id,
            )
        )

    for n in range(MESES - 1, -1, -1):
        start = _month_start(today, n)
        last = _last_usable_day(start, today)
        for kind, rows in ((EXPENSE, GASTOS), (INCOME, INGRESOS_EXTRA)):
            for category, descriptions, (low, high), times in rows:
                # El mes en curso va por la mitad: menos movimientos
                for _ in range(max(1, times * last // 31)):
                    movement(
                        kind,
                        category,
                        rng.choice(descriptions),
                        round(rng.uniform(low, high), 2),
                        start.replace(day=rng.randint(1, last)),
                    )
        # Los meses anteriores también tuvieron sueldo, alquiler, etc. (las plantillas de
        # abajo arrancan en el mes en curso)
        if n > 0:
            for kind, category, description, amount, day in RECURRENTES:
                movement(kind, category, description, amount, start.replace(day=day))

    for name, budget in PRESUPUESTOS.items():
        categories[(EXPENSE, name)].budget = budget
    db.session.add(Category(user_id=user.id, name="Salud", kind=EXPENSE, icon="\U0001F48A"))  # 💊

    accounts = {}
    for name, kind, initial in CUENTAS:
        accounts[name] = Account(
            user_id=user.id, name=name, kind=kind, currency=user.currency, initial_balance=initial
        )
        db.session.add(accounts[name])
    db.session.flush()
    db.session.add(
        Transfer(
            user_id=user.id,
            from_account_id=accounts["Banco"].id,
            to_account_id=accounts["Billetera virtual"].id,
            amount=200,
            date=today,
            description="Carga billetera",
        )
    )

    this_month = today.replace(day=1)
    templates = [
        RecurringTransaction(
            user_id=user.id,
            kind=kind,
            amount=amount,
            description=description,
            category_id=categories[(kind, category)].id,
            day_of_month=day,
            start_date=this_month,
            account_id=main.id,
        )
        for kind, category, description, amount, day in RECURRENTES
    ]
    plan = InstallmentPlan(
        user_id=user.id,
        description="Heladera",
        total_amount=1200,
        installments=6,
        first_date=_month_start(today, 1).replace(day=8),
        category_id=categories[(EXPENSE, "Hogar")].id,
        account_id=accounts["Visa"].id,
    )
    db.session.add_all([*templates, plan])
    db.session.flush()
    for template in templates:
        generate_for_template(template, today=today)
    generate_for_plan(plan, today=today)

    vacations = SavingsGoal(
        user_id=user.id, name="Vacaciones", target_amount=2000, target_date=date(today.year + 1, 6, 30)
    )
    db.session.add_all([vacations, SavingsGoal(user_id=user.id, name="Fondo de emergencia", target_amount=5000)])
    db.session.flush()
    db.session.add(GoalContribution(goal_id=vacations.id, amount=650, date=today))

    db.session.commit()
    return user


def delete_users(user_ids):
    """Borra usuarios con todos sus datos (sin commit). Explícito tabla por tabla, en orden
    de dependencias: SQLite no aplica los ON DELETE (ver CLAUDE.md, recurrentes)."""
    if not user_ids:
        return
    goal_ids = db.session.query(SavingsGoal.id).filter(SavingsGoal.user_id.in_(user_ids))
    GoalContribution.query.filter(GoalContribution.goal_id.in_(goal_ids)).delete(
        synchronize_session=False
    )
    for model in (
        SavingsGoal,
        Expense,  # antes que plantillas y planes de cuotas, que lo referencian
        Income,
        Transfer,
        RecurringTransaction,
        InstallmentPlan,
        Account,
        Category,
    ):
        model.query.filter(model.user_id.in_(user_ids)).delete(synchronize_session=False)
    User.query.filter(User.id.in_(user_ids)).delete(synchronize_session=False)


def delete_expired_demos(ttl_hours, now=None):
    """Borra los usuarios demo creados hace más de `ttl_hours` y hace commit. Devuelve
    cuántos borró. Solo toca usuarios con `is_demo`: nunca un usuario normal."""
    now = now or datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=ttl_hours)
    ids = [
        row.id
        for row in db.session.query(User.id).filter(User.is_demo.is_(True), User.created_at < cutoff)
    ]
    delete_users(ids)
    db.session.commit()
    return len(ids)
