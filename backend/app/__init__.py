import os
from datetime import timedelta

from flask import Flask, jsonify
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy
from werkzeug.middleware.proxy_fix import ProxyFix

db = SQLAlchemy()
migrate = Migrate()
limiter = Limiter(key_func=get_remote_address)


def database_url(raw):
    """Normaliza la URL de la base para SQLAlchemy con psycopg 3.

    Neon (y casi todos los proveedores) dan `postgresql://...` o `postgres://...`, que
    SQLAlchemy interpreta como psycopg2, que no está instalado. Docker ya usa
    `postgresql+psycopg://`, que queda igual.
    """
    for prefix in ("postgres://", "postgresql://"):
        if raw.startswith(prefix):
            return "postgresql+psycopg://" + raw[len(prefix):]
    return raw


def engine_options(url):
    """Opciones del pool de conexiones según dónde corre la app."""
    if not url.startswith("postgresql"):
        return {}
    options = {
        # En Vercel la función se congela entre peticiones y Neon corta las conexiones
        # inactivas: comprobar cada conexión antes de usarla evita errores al despertar.
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }
    if "-pooler." in url:
        # El pooler de Neon (PgBouncer en modo transacción) no garantiza la misma conexión
        # entre sentencias: sin esto, psycopg prepara sentencias que después no encuentra.
        options["connect_args"] = {"prepare_threshold": None}
    return options


def create_app(config=None):
    app = Flask(__name__)
    # Vercel define VERCEL=1 en sus funciones (ver deploy/VERCEL.md)
    on_vercel = bool(os.environ.get("VERCEL"))
    db_url = database_url(os.environ.get("DATABASE_URL", "sqlite:///gastos.db"))
    secure_default = "true" if on_vercel else ""
    app.config.update(
        SQLALCHEMY_DATABASE_URI=db_url,
        SECRET_KEY=os.environ.get("SECRET_KEY"),
        # La cookie de sesión es HttpOnly por defecto; Lax evita que otros sitios la envíen
        SESSION_COOKIE_SAMESITE="Lax",
        # Activar (SESSION_COOKIE_SECURE=true) cuando la app se sirva por HTTPS.
        # En Vercel siempre es HTTPS, así que ahí viene activada salvo que se diga lo contrario.
        SESSION_COOKIE_SECURE=os.environ.get("SESSION_COOKIE_SECURE", secure_default).lower()
        == "true",
        PERMANENT_SESSION_LIFETIME=timedelta(days=30),
        RATELIMIT_STORAGE_URI="memory://",
        # Pedir cotizaciones a las APIs públicas (app/rates.py); los tests lo apagan
        EXCHANGE_RATES_ONLINE=os.environ.get("EXCHANGE_RATES_ONLINE", "true").lower() != "false",
        # Modo demo (app/demo.py): botón "Probar la demo" con usuarios temporales y registro
        # cerrado. Para publicar la app como muestra, nunca en la instancia con datos reales.
        DEMO_MODE=os.environ.get("DEMO_MODE", "").lower() == "true",
        # Horas que vive un usuario demo antes de borrarse
        DEMO_TTL_HOURS=int(os.environ.get("DEMO_TTL_HOURS", "24")),
        # Tope de usuarios demo vivos a la vez: frena que alguien llene el disco
        DEMO_MAX_USERS=int(os.environ.get("DEMO_MAX_USERS", "200")),
    )
    if config:
        app.config.update(config)
    # Después de `config`, para que los tests que cambian la base tengan las opciones de esa
    app.config.setdefault(
        "SQLALCHEMY_ENGINE_OPTIONS", engine_options(app.config["SQLALCHEMY_DATABASE_URI"])
    )
    if not app.config["SECRET_KEY"]:
        raise RuntimeError("Falta SECRET_KEY: define la variable de entorno (ver .env.example)")
    if on_vercel and app.config["SQLALCHEMY_DATABASE_URI"].startswith("sqlite"):
        # En Vercel el disco es de solo lectura y no persiste: SQLite no sirve ahí
        raise RuntimeError("Falta DATABASE_URL: en Vercel hace falta una base Postgres (Neon)")

    # Solo activar si hay un proxy de confianza justo delante que SOBRESCRIBE X-Forwarded-For
    # (nginx, Caddy...). El proxy de Next no lo hace y reenvía el que mande el cliente, así que
    # confiar en él permitiría falsear la IP. Por eso el límite de intentos es por cuenta.
    proxies = int(os.environ.get("TRUSTED_PROXIES", "0"))
    if proxies:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxies)

    db.init_app(app)
    migrate.init_app(app, db)
    limiter.init_app(app)

    from .routes.accounts import bp as accounts_bp
    from .routes.auth import bp as auth_bp
    from .routes.categories import bp as categories_bp
    from .routes.expenses import bp as expenses_bp
    from .routes.goals import bp as goals_bp
    from .routes.incomes import bp as incomes_bp
    from .routes.installments import bp as installments_bp
    from .routes.profile import bp as profile_bp
    from .routes.rates import bp as rates_bp
    from .routes.recurring import bp as recurring_bp
    from .routes.summary import bp as summary_bp

    for bp in (
        accounts_bp,
        auth_bp,
        categories_bp,
        expenses_bp,
        goals_bp,
        incomes_bp,
        installments_bp,
        profile_bp,
        rates_bp,
        recurring_bp,
        summary_bp,
    ):
        app.register_blueprint(bp, url_prefix="/api")

    @app.get("/api/health")
    def health():
        return jsonify(status="ok")

    @app.get("/api/config")
    def public_config():
        """Lo que el frontend necesita saber antes de iniciar sesión (botón de demo)."""
        return jsonify(demo=app.config["DEMO_MODE"])

    @app.cli.command("limpiar-demos")
    def limpiar_demos():
        """Borra los usuarios demo que pasaron DEMO_TTL_HOURS."""
        from .demo import delete_expired_demos

        count = delete_expired_demos(app.config["DEMO_TTL_HOURS"])
        print(f"Usuarios demo borrados: {count}")

    @app.errorhandler(404)
    def not_found(_err):
        return jsonify(errors={"not_found": "No encontrado"}), 404

    @app.errorhandler(429)
    def too_many_requests(_err):
        return jsonify(errors={"rate_limit": "Demasiados intentos, espera un minuto"}), 429

    return app
