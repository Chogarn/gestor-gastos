import pytest
from sqlalchemy import NullPool, create_engine, make_url, text

from app import create_app, db
from helpers import TEST_DB_URL, register


@pytest.fixture(scope="session")
def postgres_engine():
    """Conexión para vaciar la base entre tests; None con SQLite en memoria."""
    url = make_url(TEST_DB_URL)
    if url.get_backend_name() != "postgresql":
        yield None
        return
    # Se borra todo antes de cada test: que nunca apunte a una base con datos de verdad
    if not (url.database or "").endswith("_test"):
        pytest.exit("TEST_DATABASE_URL: el nombre de la base debe terminar en _test", returncode=2)
    engine = create_engine(url, poolclass=NullPool)
    yield engine
    engine.dispose()


@pytest.fixture(autouse=True)
def empty_database(postgres_engine):
    """Con SQLite cada app tiene su propia base vacía; en Postgres hay una sola para todas."""
    if postgres_engine is None:
        return
    with postgres_engine.begin() as connection:
        # Conexiones que dejaron abiertas las apps de tests anteriores: bloquearían el DROP
        connection.execute(
            text(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity"
                " WHERE datname = current_database() AND pid <> pg_backend_pid()"
            )
        )
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))


@pytest.fixture
def app():
    app = create_app(
        {
            "SQLALCHEMY_DATABASE_URI": TEST_DB_URL,
            "TESTING": True,
            "SECRET_KEY": "clave-de-tests",
            "RATELIMIT_ENABLED": False,
            # Nunca salir a internet a buscar cotizaciones (los tests de app/rates.py
            # reemplazan la llamada HTTP)
            "EXCHANGE_RATES_ONLINE": False,
        }
    )
    with app.app_context():
        db.create_all()
        yield app
        db.session.remove()
        db.drop_all()


@pytest.fixture
def client(app):
    """Cliente con sesión iniciada de la usuaria Ana (con sus categorías por defecto)."""
    c = app.test_client()
    assert register(c, "ana@example.com").status_code == 201
    return c


@pytest.fixture
def other_client(app):
    """Cliente con sesión iniciada de otra usuaria distinta (Bea)."""
    c = app.test_client()
    assert register(c, "bea@example.com").status_code == 201
    return c
