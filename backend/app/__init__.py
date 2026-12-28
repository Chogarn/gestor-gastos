import ipaddress
import os
from datetime import timedelta

from flask import Flask, abort, current_app, jsonify, request
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy
from werkzeug.middleware.proxy_fix import ProxyFix

db = SQLAlchemy()
migrate = Migrate()


def client_ip():
    """IP de quien hace la petición, para los límites de intentos.

    En Vercel viene en una cabecera que la plataforma sobrescribe (no se puede falsificar).
    En Docker solo se ve la del proxy de Next, igual para todos: ahí estos límites son un
    contador compartido (ver "Auth" en CLAUDE.md).
    """
    if current_app.config["ON_VERCEL"]:
        ip = request.headers.get("X-Vercel-Forwarded-For") or get_remote_address()
        try:
            address = ipaddress.ip_address(ip)
        except ValueError:
            return ip
        if address.version == 6:
            # Una conexión IPv6 tiene millones de direcciones (un /64): cuentan como una
            return str(ipaddress.ip_network((address, 64), strict=False))
        return ip
    return get_remote_address()


limiter = Limiter(key_func=client_ip)


# Ningún formulario de la app se acerca a esto
MAX_BODY_BYTES = 64 * 1024
# Salvo importar un resumen: el archivo (hasta 1 MB, app/statements.py) y la lista ya revisada
MAX_IMPORT_BODY_BYTES = 1024 * 1024 + 64 * 1024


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


REGISTRATION_MODES = ("open", "invite", "closed")


def email_list(raw):
    """"Ana@x.com, bea@x.com" -> {"ana@x.com", "bea@x.com"}"""
    return {email.strip().lower() for email in raw.split(",") if email.strip()}


def default_app_url(on_vercel):
    host = os.environ.get("VERCEL_PROJECT_PRODUCTION_URL")
    if on_vercel:
        return f"https://{host}" if host else ""
    return "http://localhost:3000"


def check_access_config(config, on_vercel):
    """No arrancar con una configuración de acceso a medias: mejor un error aquí que gente
    que se registra y nunca recibe el correo."""
    if config["REGISTRATION"] not in REGISTRATION_MODES:
        raise RuntimeError(f"REGISTRATION debe ser uno de: {', '.join(REGISTRATION_MODES)}")
    if config["DEMO_MODE"] and config["REGISTRATION"] == "closed":
        return  # solo demo: sin cuentas ni correos
    if on_vercel and not config["APP_URL"]:
        raise RuntimeError("Falta APP_URL: la dirección pública, para los enlaces de los correos")
    # Cookie Secure = servida por HTTPS, o sea publicada
    if config["EMAIL_VERIFICATION"] and config["SESSION_COOKIE_SECURE"] and not config["SMTP_HOST"]:
        raise RuntimeError("Falta SMTP_HOST: sin él no se pueden mandar los correos de verificación")


def create_app(config=None):
    app = Flask(__name__)
    # Vercel define VERCEL=1 en sus funciones (ver deploy/VERCEL.md)
    on_vercel = bool(os.environ.get("VERCEL"))
    db_url = database_url(os.environ.get("DATABASE_URL", "sqlite:///gastos.db"))
    secure_default = "true" if on_vercel else ""
    smtp_host = os.environ.get("SMTP_HOST", "").strip()
    smtp_user = os.environ.get("SMTP_USER", "").strip()
    demo_mode = os.environ.get("DEMO_MODE", "").lower() == "true"
    registration_default = "closed" if demo_mode else "invite" if on_vercel else "open"
    verification_default = "true" if on_vercel or smtp_host else "false"
    app.config.update(
        SQLALCHEMY_DATABASE_URI=db_url,
        SECRET_KEY=os.environ.get("SECRET_KEY"),
        # La cookie de sesión es HttpOnly por defecto; Lax evita que otros sitios la envíen
        SESSION_COOKIE_SAMESITE="Lax",
        # Activar (SESSION_COOKIE_SECURE=true) cuando la app se sirva por HTTPS.
        # En Vercel siempre es HTTPS, así que ahí viene activada salvo que se diga lo contrario.
        SESSION_COOKIE_SECURE=os.environ.get("SESSION_COOKIE_SECURE", secure_default).lower()
        == "true",
        # Días sin usar la app hasta tener que volver a entrar: cada visita renueva el plazo.
        # Corto a propósito (son datos de dinero), por si queda abierta en otro equipo.
        PERMANENT_SESSION_LIFETIME=timedelta(days=7),
        ON_VERCEL=on_vercel,
        # Los intentos se cuentan en la base (app/rate_limits.py): así el límite es el mismo
        # aunque haya varias instancias del backend, como en Vercel.
        RATELIMIT_STORAGE_URI="database://",
        # Si falla ese conteo se sigue en memoria: más flojo, pero la app sigue andando
        RATELIMIT_IN_MEMORY_FALLBACK_ENABLED=True,
        CONTACT_EMAIL=os.environ.get("CONTACT_EMAIL", "").strip(),
        CONTACT_NAME=os.environ.get("CONTACT_NAME", "").strip(),
        # Pedir cotizaciones a las APIs públicas (app/rates.py); los tests lo apagan
        EXCHANGE_RATES_ONLINE=os.environ.get("EXCHANGE_RATES_ONLINE", "true").lower() != "false",
        # Modo demo (app/demo.py): botón "Probar la demo" con usuarios temporales. Puede convivir
        # con cuentas normales: el registro queda cerrado salvo que REGISTRATION diga otra cosa.
        DEMO_MODE=demo_mode,
        # Horas que vive un usuario demo antes de borrarse
        DEMO_TTL_HOURS=int(os.environ.get("DEMO_TTL_HOURS", "24")),
        # Tope de usuarios demo vivos a la vez: frena que alguien llene el disco
        DEMO_MAX_USERS=int(os.environ.get("DEMO_MAX_USERS", "200")),
        # Quién puede crear una cuenta: "open", "invite" (solo INVITED_EMAILS) o "closed".
        # Si no se dice nada: cerrado en modo demo y solo con invitación en Vercel.
        REGISTRATION=(os.environ.get("REGISTRATION") or registration_default).strip().lower(),
        INVITED_EMAILS=email_list(os.environ.get("INVITED_EMAILS", "")),
        # Pedir que se confirme el correo antes de entrar (app/verification.py)
        EMAIL_VERIFICATION=(
            os.environ.get("EMAIL_VERIFICATION") or verification_default
        ).lower() == "true",
        # Dirección pública de la app, para los enlaces de los correos
        APP_URL=(os.environ.get("APP_URL") or default_app_url(on_vercel)).rstrip("/"),
        SMTP_HOST=smtp_host,
        SMTP_PORT=int(os.environ.get("SMTP_PORT") or "587"),
        SMTP_USER=smtp_user,
        SMTP_PASSWORD=os.environ.get("SMTP_PASSWORD", ""),
        MAIL_FROM=os.environ.get("MAIL_FROM") or smtp_user or "gestor@localhost",
        # En Vercel la función puede congelarse al responder y cortar un hilo a medias
        MAIL_ASYNC=not on_vercel,
        MAX_CONTENT_LENGTH=MAX_BODY_BYTES,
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

    check_access_config(app.config, on_vercel)

    # Solo activar si hay un proxy de confianza justo delante que SOBRESCRIBE X-Forwarded-For
    # (nginx, Caddy...). El proxy de Next no lo hace y reenvía el que mande el cliente, así que
    # confiar en él permitiría falsear la IP. Por eso el límite de intentos es por cuenta.
    proxies = int(os.environ.get("TRUSTED_PROXIES", "0"))
    if proxies:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxies)

    db.init_app(app)
    migrate.init_app(app, db)
    from . import rate_limits  # noqa: F401  registra el almacenamiento "database://"

    @app.before_request
    def reject_huge_bodies():
        # Antes que el límite de intentos, que lee el cuerpo para saber de qué cuenta es
        limit = MAX_BODY_BYTES
        if request.blueprint == "imports":
            limit = request.max_content_length = MAX_IMPORT_BODY_BYTES
        if (request.content_length or 0) > limit:
            abort(413)

    limiter.init_app(app)

    from .quotas import QuotaExceeded
    from .routes.accounts import bp as accounts_bp
    from .routes.auth import bp as auth_bp
    from .routes.categories import bp as categories_bp
    from .routes.expenses import bp as expenses_bp
    from .routes.goals import bp as goals_bp
    from .routes.imports import bp as imports_bp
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
        imports_bp,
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
        """Lo que el frontend necesita saber antes de iniciar sesión (demo, registro y contacto)."""
        return jsonify(
            demo=app.config["DEMO_MODE"],
            registration=app.config["REGISTRATION"],
            # Página de privacidad: a quién escribir y quién es responsable de los datos
            contact=app.config["CONTACT_EMAIL"] or None,
            owner=app.config["CONTACT_NAME"] or None,
        )

    @app.cli.command("limpiar-demos")
    def limpiar_demos():
        """Borra los usuarios demo que pasaron DEMO_TTL_HOURS."""
        from .demo import delete_expired_demos

        count = delete_expired_demos(app.config["DEMO_TTL_HOURS"])
        print(f"Usuarios demo borrados: {count}")

    @app.cli.command("preparar-usuario-app")
    def preparar_usuario_app():
        """Crea el usuario de Postgres con permisos mínimos (APP_DB_USER, APP_DB_PASSWORD)."""
        import click

        from .db_role import prepare_app_role

        if db.engine.dialect.name != "postgresql":
            raise click.ClickException("Solo hace falta en Postgres")
        name = os.environ.get("APP_DB_USER")
        try:
            with db.engine.begin() as connection:
                prepare_app_role(
                    connection.connection.driver_connection,
                    name,
                    os.environ.get("APP_DB_PASSWORD"),
                )
        except ValueError as err:
            raise click.ClickException(str(err)) from err
        print(f"Usuario {name} listo, con permisos mínimos")

    @app.errorhandler(404)
    def not_found(_err):
        return jsonify(errors={"not_found": "No encontrado"}), 404

    @app.errorhandler(413)
    def too_large(_err):
        return jsonify(errors={"body": "El pedido es demasiado grande"}), 413

    @app.errorhandler(QuotaExceeded)
    def quota_exceeded(err):
        db.session.rollback()
        return jsonify(errors={"quota": str(err)}), 409

    @app.errorhandler(429)
    def too_many_requests(_err):
        return jsonify(errors={"rate_limit": "Demasiados intentos, prueba de nuevo más tarde"}), 429

    return app
