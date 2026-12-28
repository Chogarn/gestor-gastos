"""Importar el resumen de un banco en CSV o Excel (ver app/statements.py y app/importing.py).

Son tres pasos sin estado en el servidor: leer el archivo y devolver lo que se encontró (no se
guarda nada), guardar los movimientos ya revisados y, si hace falta, deshacer.
"""

import json

from flask import Blueprint, jsonify, request

from .. import db, limiter
from ..accounts import resolve_account
from ..auth import current_user_id, require_login
from ..importing import EXPENSE, INCOME, TRANSFER, review, save, undo
from ..models import Account
from ..schemas import ValidationError
from ..statements import (
    MAX_FILE_BYTES,
    ROLES,
    StatementError,
    detect_columns,
    extract_movements,
    read_table,
    sample,
)

bp = Blueprint("imports", __name__)
bp.before_request(require_login)

# Leer un Excel cuesta bastante más que cualquier otro pedido
import_limit = limiter.limit("30 per minute", key_func=lambda: f"importar:{current_user_id()}")


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    db.session.rollback()
    return jsonify(errors=err.errors), 400


@bp.errorhandler(StatementError)
def handle_statement_error(err):
    return jsonify(errors={"file": str(err)}), 400


def _account(raw):
    return db.session.get(Account, resolve_account(raw))


def _chosen_columns(raw, width):
    """Las columnas que eligió la persona ({rol: posición}), o None si no eligió."""
    if not raw:
        return None
    try:
        data = json.loads(raw)
        columns = {role: data[role] for role in ROLES if data.get(role) is not None}
    except (ValueError, TypeError, AttributeError, RecursionError):
        raise ValidationError({"columns": "No se entienden las columnas"})
    if not all(type(i) is int and 0 <= i < width for i in columns.values()):
        raise ValidationError({"columns": "No se entienden las columnas"})
    if "date" not in columns or "description" not in columns:
        raise ValidationError({"columns": "Indica cuál es la fecha y cuál la descripción"})
    if "amount" in columns:
        columns.pop("debit", None)
        columns.pop("credit", None)
    elif "debit" not in columns and "credit" not in columns:
        raise ValidationError({"columns": "Indica en qué columna está el importe"})
    if len(set(columns.values())) < len(columns):
        raise ValidationError({"columns": "Cada columna puede ser una sola cosa"})
    return columns


@bp.post("/import/preview")
@import_limit
def preview():
    """Formulario con `file` y `account_id`; opcionales, `columns` y `positive` si la persona
    corrige lo que se dedujo. Si no se reconocen las columnas, `rows` es null y `sample` sirve
    para preguntarlas."""
    account = _account(request.form.get("account_id", type=int))
    file = request.files.get("file")
    if file is None:
        raise ValidationError({"file": "Elige un archivo"})
    table = read_table(file.stream.read(MAX_FILE_BYTES + 1))

    first_line = 0
    columns = _chosen_columns(request.form.get("columns"), len(table[0]))
    if columns is None and (detected := detect_columns(table)):
        header, columns = detected
        first_line = header + 1
    result = {"sample": sample(table), "columns": columns, "positive": None, "skipped": 0}
    if columns is None:
        return jsonify(**result, rows=None)

    movements, result["skipped"], result["positive"] = extract_movements(
        table,
        columns,
        first_line,
        is_card=account.kind == "card",
        positive=request.form.get("positive"),
    )
    return jsonify(**result, rows=review(movements, account))


@bp.post("/import")
@import_limit
def create_import():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or type(data.get("account_id")) is not int:
        raise ValidationError({"account_id": "Elige la cuenta"})
    created = save(_account(data["account_id"]), data.get("rows"))
    ids = {kind: [row.id for row in created[kind]] for kind in (EXPENSE, INCOME, TRANSFER)}
    db.session.commit()
    return jsonify(ids), 201


@bp.post("/import/undo")
@import_limit
def undo_import():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValidationError({"rows": "No se entiende qué deshacer"})
    deleted = undo(data)
    db.session.commit()
    return jsonify(deleted=deleted)
