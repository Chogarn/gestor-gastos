"""Contadores de intentos (Flask-Limiter) en la base de la app.

Tienen que ser compartidos: en Vercel hay varias instancias del backend a la vez y cada una
llevaría su propia cuenta en memoria. La librería `limits` no trae soporte para Postgres, así
que aquí está el almacenamiento que le falta: lo registra con el esquema `database://`.

Solo implementa la estrategia "fixed-window", la que Flask-Limiter usa por defecto.
"""

import hashlib
import hmac
import time

from flask import current_app
from limits.storage import Storage
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.exc import SQLAlchemyError

from . import db
from .models import RateLimit


def _hashed(key):
    """Las claves llevan el email o la IP de quien intenta entrar: se guarda solo su huella."""
    secret = current_app.config["SECRET_KEY"]
    secret = secret if isinstance(secret, bytes) else secret.encode()
    return hmac.new(secret, key.encode(errors="replace"), hashlib.sha256).hexdigest()


class DatabaseStorage(Storage):
    """Cada operación usa su propia transacción, aparte de la sesión de la petición: un intento
    queda contado aunque la petición termine en error y se deshaga."""

    STORAGE_SCHEME = ["database"]

    @property
    def base_exceptions(self):
        return SQLAlchemyError

    def incr(self, key, expiry, amount=1):
        now = time.time()
        # Sumar y leer en una sola sentencia: con dos, varios intentos simultáneos leerían el
        # mismo número y pasarían de más
        dialect = postgresql if db.engine.dialect.name == "postgresql" else sqlite
        insert = dialect.insert(RateLimit).values(
            key=_hashed(key), count=amount, expires_at=now + expiry
        )
        expired = RateLimit.expires_at <= now
        statement = insert.on_conflict_do_update(
            index_elements=[RateLimit.key],
            set_={
                "count": db.case((expired, amount), else_=RateLimit.count + amount),
                "expires_at": db.case((expired, now + expiry), else_=RateLimit.expires_at),
            },
        ).returning(RateLimit.count)
        with db.engine.begin() as connection:
            count = connection.scalar(statement)
        if count == amount:  # empieza una ventana: buen momento para limpiar las vencidas
            self._delete_expired(now)
        return count

    def _delete_expired(self, now):
        # SKIP LOCKED (solo Postgres; SQLite lo ignora): no esperar a otra petición que esté
        # usando o borrando la misma fila
        expired = (
            db.select(RateLimit.key)
            .where(RateLimit.expires_at <= now)
            .with_for_update(skip_locked=True)
        )
        with db.engine.begin() as connection:
            connection.execute(db.delete(RateLimit).where(RateLimit.key.in_(expired)))

    def _current(self, column, key):
        query = db.select(column).where(
            RateLimit.key == _hashed(key), RateLimit.expires_at > time.time()
        )
        with db.engine.connect() as connection:
            return connection.scalar(query)

    def get(self, key):
        return self._current(RateLimit.count, key) or 0

    def get_expiry(self, key):
        return self._current(RateLimit.expires_at, key) or time.time()

    def check(self):
        try:
            with db.engine.connect() as connection:
                connection.execute(db.select(RateLimit.key).limit(1))
            return True
        except SQLAlchemyError:
            return False

    def reset(self):
        with db.engine.begin() as connection:
            return connection.execute(db.delete(RateLimit)).rowcount

    def clear(self, key):
        with db.engine.begin() as connection:
            connection.execute(db.delete(RateLimit).where(RateLimit.key == _hashed(key)))
