"""Configuración según dónde corre la app: Docker o Vercel + Neon (deploy/VERCEL.md)."""

import pytest

from app import create_app, database_url, engine_options

NEON = "ep-ejemplo-123.us-east-2.aws.neon.tech/neondb?sslmode=require"
NEON_POOLER = "ep-ejemplo-123-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"


def test_database_url_usa_psycopg_3():
    assert database_url(f"postgresql://u:p@{NEON}") == f"postgresql+psycopg://u:p@{NEON}"
    assert database_url(f"postgres://u:p@{NEON}") == f"postgresql+psycopg://u:p@{NEON}"


def test_database_url_deja_igual_docker_y_sqlite():
    docker = "postgresql+psycopg://gastos:clave@db:5432/gastos"
    assert database_url(docker) == docker
    assert database_url("sqlite:///gastos.db") == "sqlite:///gastos.db"


def test_engine_options_postgres_revisa_conexiones():
    opts = engine_options(f"postgresql+psycopg://u:p@{NEON}")
    assert opts["pool_pre_ping"] is True
    assert "connect_args" not in opts


def test_engine_options_pooler_de_neon_sin_sentencias_preparadas():
    opts = engine_options(f"postgresql+psycopg://u:p@{NEON_POOLER}")
    assert opts["connect_args"] == {"prepare_threshold": None}


def test_engine_options_sqlite_sin_opciones():
    assert engine_options("sqlite://") == {}


def test_en_vercel_sin_base_postgres_no_arranca(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        create_app({"SECRET_KEY": "x"})


def test_en_vercel_la_cookie_es_segura(monkeypatch):
    # Crear la app arma el motor de Postgres: hace falta psycopg (está en Docker y en Vercel)
    pytest.importorskip("psycopg")
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("DATABASE_URL", f"postgresql://u:p@{NEON_POOLER}")
    monkeypatch.delenv("SESSION_COOKIE_SECURE", raising=False)
    # Publicada pide confirmar el correo: sin servidor de correo ni dirección no arranca
    monkeypatch.setenv("SMTP_HOST", "smtp.example")
    monkeypatch.setenv("APP_URL", "https://gastos.example")
    monkeypatch.setenv("REDIS_URL", "rediss://redis.example:6379")
    app = create_app({"SECRET_KEY": "x"})
    assert app.config["SESSION_COOKIE_SECURE"] is True
    assert app.config["SQLALCHEMY_DATABASE_URI"].startswith("postgresql+psycopg://")


def test_fuera_de_vercel_la_cookie_sigue_igual(monkeypatch):
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("SESSION_COOKIE_SECURE", raising=False)
    app = create_app({"SECRET_KEY": "x", "SQLALCHEMY_DATABASE_URI": "sqlite://"})
    assert app.config["SESSION_COOKIE_SECURE"] is False
