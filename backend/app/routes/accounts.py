from flask import Blueprint, jsonify, request

from .. import db
from ..accounts import account_balances, account_in_use, resolve_account
from ..auth import current_user_id, get_owned_or_404, require_login
from ..models import Account, Transfer
from ..schemas import ValidationError, parse_month, validate_account, validate_transfer

bp = Blueprint("accounts", __name__)
bp.before_request(require_login)


@bp.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify(errors=err.errors), 400


def _name_taken(name, exclude_id=None):
    query = Account.query.filter_by(user_id=current_user_id(), name=name)
    if exclude_id is not None:
        query = query.filter(Account.id != exclude_id)
    return query.first() is not None


def _name_conflict():
    return jsonify(errors={"name": "Ya tienes una cuenta con ese nombre"}), 409


# --- Cuentas ---


@bp.get("/accounts")
def list_accounts():
    """Cuentas del usuario con su saldo actual, en el orden en que se crearon."""
    user_id = current_user_id()
    balances = account_balances(user_id)
    accounts = Account.query.filter_by(user_id=user_id).order_by(Account.id).all()
    return jsonify([a.to_dict(balances[a.id]) for a in accounts])


@bp.post("/accounts")
def create_account():
    fields = validate_account(request.get_json(silent=True))
    if _name_taken(fields["name"]):
        return _name_conflict()
    account = Account(user_id=current_user_id(), **fields)
    db.session.add(account)
    db.session.commit()
    return jsonify(account.to_dict()), 201


@bp.put("/accounts/<int:account_id>")
def update_account(account_id):
    """Edita nombre, tipo y/o saldo inicial: solo cambia lo que venga en el body."""
    account = get_owned_or_404(Account, account_id)
    fields = validate_account(request.get_json(silent=True), partial=True)
    if "name" in fields and _name_taken(fields["name"], exclude_id=account.id):
        return _name_conflict()
    for key, value in fields.items():
        setattr(account, key, value)
    db.session.commit()
    return jsonify(account.to_dict(account_balances(current_user_id())[account.id]))


@bp.delete("/accounts/<int:account_id>")
def delete_account(account_id):
    account = get_owned_or_404(Account, account_id)
    if Account.query.filter_by(user_id=current_user_id()).count() == 1:
        return jsonify(errors={"account": "Es tu única cuenta, no se puede borrar"}), 409
    if account_in_use(account):
        return (
            jsonify(
                errors={
                    "account": "Tiene movimientos, transferencias o metas de ahorro, "
                    "no se puede borrar"
                }
            ),
            409,
        )
    db.session.delete(account)
    db.session.commit()
    return "", 204


# --- Transferencias ---


def _transfer_fields():
    fields = validate_transfer(request.get_json(silent=True))
    resolve_account(fields["from_account_id"], field="from_account_id")
    resolve_account(fields["to_account_id"], field="to_account_id")
    return fields


@bp.get("/transfers")
def list_transfers():
    """Más recientes primero; `?month=YYYY-MM` y `?account_id=N` (origen o destino) opcionales."""
    query = Transfer.query.filter_by(user_id=current_user_id())
    if month := request.args.get("month"):
        start, end = parse_month(month)
        query = query.filter(Transfer.date >= start, Transfer.date < end)
    if account_id := request.args.get("account_id", type=int):
        query = query.filter(
            (Transfer.from_account_id == account_id) | (Transfer.to_account_id == account_id)
        )
    query = query.order_by(Transfer.date.desc(), Transfer.id.desc())
    return jsonify([t.to_dict() for t in query.all()])


@bp.post("/transfers")
def create_transfer():
    transfer = Transfer(user_id=current_user_id(), **_transfer_fields())
    db.session.add(transfer)
    db.session.commit()
    return jsonify(transfer.to_dict()), 201


@bp.put("/transfers/<int:transfer_id>")
def update_transfer(transfer_id):
    transfer = get_owned_or_404(Transfer, transfer_id)
    for key, value in _transfer_fields().items():
        setattr(transfer, key, value)
    db.session.commit()
    return jsonify(transfer.to_dict())


@bp.delete("/transfers/<int:transfer_id>")
def delete_transfer(transfer_id):
    transfer = get_owned_or_404(Transfer, transfer_id)
    db.session.delete(transfer)
    db.session.commit()
    return "", 204
