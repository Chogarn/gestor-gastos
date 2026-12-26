"""Contadores de intentos en la base (app/rate_limits.py)."""

import time

import pytest
from helpers import TEST_DB_URL, login

from app import create_app, db, limiter
from app.models import RateLimit
from app.rate_limits import DatabaseStorage


def make_app():
    return create_app(
        {
            "SQLALCHEMY_DATABASE_URI": TEST_DB_URL,
            "TESTING": True,
            "SECRET_KEY": "clave-de-tests",
            "RATELIMIT_ENABLED": True,
        }
    )


@pytest.fixture
def storage(app):
    return DatabaseStorage()


def rows():
    db.session.rollback()
    return db.session.scalars(db.select(RateLimit)).all()


def test_cuenta_y_separa_por_clave(storage):
    assert [storage.incr("a", 60) for _ in range(3)] == [1, 2, 3]
    assert storage.incr("b", 60, amount=2) == 2
    assert (storage.get("a"), storage.get("b"), storage.get("c")) == (3, 2, 0)
    assert storage.get_expiry("a") == pytest.approx(time.time() + 60, abs=5)


def test_la_ventana_no_se_alarga_y_al_vencer_empieza_de_cero(storage, monkeypatch):
    start = time.time()
    storage.incr("a", 60)
    monkeypatch.setattr("app.rate_limits.time.time", lambda: start + 50)
    assert storage.incr("a", 60) == 2
    monkeypatch.setattr("app.rate_limits.time.time", lambda: start + 61)
    assert storage.get("a") == 0
    assert storage.incr("a", 60) == 1


def test_las_vencidas_se_borran_solas(storage, monkeypatch):
    storage.incr("vieja", 60)
    storage.incr("vigente", 3600)
    later = time.time() + 120
    monkeypatch.setattr("app.rate_limits.time.time", lambda: later)
    storage.incr("nueva", 60)
    assert len(rows()) == 2
    assert storage.get("vigente") == 1


def test_borrar_una_o_todas(storage):
    storage.incr("a", 60)
    storage.incr("b", 60)
    storage.clear("a")
    assert (storage.get("a"), storage.get("b")) == (0, 1)
    assert storage.reset() == 1
    assert rows() == []


def test_los_intentos_quedan_en_la_base_sin_el_email():
    app = make_app()
    with app.app_context():
        db.create_all()
        assert isinstance(limiter.storage, DatabaseStorage)
        assert login(app.test_client(), "victima@example.com").status_code == 401
        saved = rows()
        assert {row.count for row in saved} == {1}
        assert all(len(row.key) == 64 and "victima" not in row.key for row in saved)


def test_si_falla_la_tabla_se_cuenta_en_memoria():
    app = make_app()
    with app.app_context():
        db.create_all()
        RateLimit.__table__.drop(db.engine)
        assert DatabaseStorage().check() is False
        client = app.test_client()
        statuses = [login(client, "victima@example.com").status_code for _ in range(12)]
        assert 500 not in statuses
        assert statuses[-1] == 429
