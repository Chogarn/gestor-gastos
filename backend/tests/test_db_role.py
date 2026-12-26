"""Usuario de Postgres con permisos mínimos (app/db_role.py).

Los permisos en sí solo existen en Postgres: se prueban en un stack desechable.
"""

import pytest
from helpers import TEST_DB_URL

from app.db_role import check_credentials


@pytest.mark.parametrize("name, password", [("", "x" * 32), ("gastos_app", ""), (None, None)])
def test_faltan_credenciales(name, password):
    with pytest.raises(ValueError, match="Faltan"):
        check_credentials(name, password)


def test_clave_corta():
    with pytest.raises(ValueError, match="16"):
        check_credentials("gastos_app", "corta")


def test_credenciales_validas():
    check_credentials("gastos_app", "x" * 32)


@pytest.mark.skipif(not TEST_DB_URL.startswith("sqlite"), reason="solo tiene sentido en SQLite")
def test_el_comando_no_sirve_en_sqlite(app, monkeypatch):
    monkeypatch.setenv("APP_DB_USER", "gastos_app")
    monkeypatch.setenv("APP_DB_PASSWORD", "x" * 32)
    result = app.test_cli_runner().invoke(args=["preparar-usuario-app"])
    assert result.exit_code != 0
    assert "Postgres" in result.output
