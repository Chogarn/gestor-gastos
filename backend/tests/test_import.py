"""Importar un resumen: revisar, guardar y deshacer (app/importing.py)."""

import io
import json
from datetime import date

import pytest
from helpers import cat, new_expense, new_income

from app import MAX_IMPORT_BODY_BYTES, db, quotas, rates
from app.importing import merchant
from app.models import Expense, ExchangeRate, Income, Transfer

HEAD = "Fecha;Concepto;Importe\n"


def preview(client, text, account_id=None, **form):
    data = {"file": (io.BytesIO((HEAD + text).encode()), "resumen.csv"), **form}
    if account_id:
        data["account_id"] = str(account_id)
    return client.post("/api/import/preview", data=data)


def add_account(client, name, kind="bank", currency="USD"):
    response = client.post("/api/accounts", json={"name": name, "kind": kind, "currency": currency})
    assert response.status_code == 201, response.json
    return response.json["id"]


def main_account(client):
    return client.get("/api/accounts").json[0]["id"]


def item(client, **overrides):
    return {
        "kind": "expense",
        "date": "2026-09-10",
        "description": "Super",
        "amount": "12.50",
        "category_id": cat(client, "Comida"),
        **overrides,
    }


def save(client, rows, account_id=None):
    return client.post(
        "/api/import", json={"account_id": account_id or main_account(client), "rows": rows}
    )


@pytest.mark.parametrize(
    "text,key,label",
    [
        ("COMPRA TARJ. 5402XXXXXXXX1234 MERCADONA VALENCIA", "mercadona valencia", "Mercadona Valencia"),
        ("Bizum 4471", "bizum", "Bizum"),
        ("Pago con tarjeta en Metro", "metro", "Metro"),
        ("PAGO TARJETA", "pago tarjeta", "Pago Tarjeta"),
        ("123456", "123456", "123456"),
    ],
)
def test_nombre_del_comercio(text, key, label):
    assert merchant(text) == (key, label)


def test_revisar_sugiere_categoria_segun_el_historial_o_palabras_conocidas(client):
    new_expense(client, description="Verdulería Pepe", category_id=cat(client, "Hogar"))
    new_expense(client, description="Bizum 1111", category_id=cat(client, "Ocio"))
    rows = preview(
        client,
        "22/12/2026;COMPRA TARJ. 1234 VERDULERIA PEPE;-5\n"
        "22/12/2026;METRO MADRID;-8,40\n"
        "21/12/2026;Bizum 4471;-25\n"
        "20/12/2026;NOMINA ACME;1.850,00\n",
    ).json["rows"]
    assert [r["category_id"] for r in rows] == [
        cat(client, "Hogar"),
        cat(client, "Transporte"),
        None,  # un bizum puede ser cualquier cosa
        cat(client, "Salario", "income"),
    ]
    assert rows[0]["description"] == "COMPRA TARJ. 1234 VERDULERIA PEPE"
    assert Expense.query.count() == 2  # revisar no guarda nada


def test_las_sugerencias_no_salen_de_otra_persona(client, other_client):
    new_expense(other_client, description="Zapatería Luna")
    assert preview(client, "22/12/2026;Zapateria Luna;-5\n").json["rows"][0]["category_id"] is None


def test_repetidos_uno_por_cada_movimiento_ya_cargado(client, other_client):
    new_expense(client, amount="8.40", date="2026-12-10", description="Metro")
    new_expense(client, amount="8.40", date="2026-12-14", description="Metro")
    new_income(client, amount="8.40", date="2026-12-12")
    new_expense(other_client, amount="99", date="2026-12-10")
    rows = preview(
        client,
        "10/12/2026;Metro;-8,40\n11/12/2026;Metro;-8,40\n12/12/2026;Metro;-8,40\n"
        "10/12/2026;Ajeno;-99\n25/12/2026;Metro;-8,40\n",
    ).json["rows"]
    # El del 10 es idéntico y el del 14 se empareja con el más cercano (el 12)
    assert [bool(r["duplicate"]) for r in rows] == [True, False, True, False, False]
    assert rows[0]["duplicate"]["source"] == "manual"


def test_repetido_de_una_recurrente_con_otra_fecha(client):
    today = date.today()
    client.post(
        "/api/recurring",
        json={
            "kind": "expense",
            "amount": "13.99",
            "description": "Netflix",
            "category_id": cat(client, "Ocio"),
            "day_of_month": 10,
        },
    )
    row = preview(client, f"17/{today:%m/%Y};NETFLIX.COM;-13,99\n").json["rows"][0]
    assert row["duplicate"]["source"] == "generated"


def test_pago_de_tarjeta_visto_desde_las_dos_cuentas(client):
    bank = main_account(client)
    card = add_account(client, "Visa Oro", "card")
    add_account(client, "Caja de ahorro", "bank")
    rows = preview(
        client,
        "19/12/2026;PAGO TARJETA;-310,50\n18/12/2026;Traspaso a Caja de ahorro;-50\n"
        "17/12/2026;Pago con tarjeta en Bar;-5\n16/12/2026;Cajero automatico;-40\n",
        bank,
    ).json["rows"]
    assert [r["transfer"] for r in rows] == [True, True, False, False]
    assert rows[0]["other_account_id"] == card

    saved = save(
        client,
        [{**item(client, date="2026-12-19", amount="310.50"), "category_id": None, "other_account_id": card}],
        bank,
    )
    assert saved.status_code == 201
    transfer = db.session.get(Transfer, saved.json["transfer"][0])
    assert (transfer.from_account_id, transfer.to_account_id) == (bank, card)
    # En el resumen de la tarjeta el mismo pago ya está
    row = preview(
        client, "20/12/2026;SU PAGO;-310,50\n19/12/2026;a;1\n18/12/2026;b;2\n", card
    ).json["rows"][0]
    assert row["kind"] == "income"
    assert row["duplicate"]["source"] == "transfer"


def test_columnas_desconocidas_se_preguntan(client):
    file = lambda: (io.BytesIO(b"x;y;z\n22/12/2026;Super;-5\n"), "a.csv")  # noqa: E731
    asked = client.post("/api/import/preview", data={"file": file()}).json
    assert asked["rows"] is None and asked["sample"][0] == ["x", "y", "z"]

    def answer(columns):
        return client.post(
            "/api/import/preview", data={"file": file(), "columns": json.dumps(columns)}
        )

    good = answer({"date": 0, "description": 1, "amount": 2})
    assert [r["description"] for r in good.json["rows"]] == ["Super"]
    for bad in ({"date": 0}, {"date": 0, "description": 1}, {"date": 0, "description": 0, "amount": 2},
                {"date": 0, "description": 1, "amount": 9}, {"date": "0"}, [1], 5):
        assert answer(bad).status_code == 400, bad


def test_guardar_y_deshacer(client, other_client):
    before = new_expense(client).json["id"]
    foreign = new_expense(other_client).json["id"]
    saved = save(
        client,
        [
            item(client),
            item(client, description="Sueldo", kind="income", category_id=cat(client, "Salario", "income")),
        ],
    )
    assert saved.status_code == 201
    assert Income.query.one().base_amount == 12.5
    ids = saved.json
    # Meter ids de más no borra lo ajeno
    ids["expense"].append(foreign)
    assert other_client.post("/api/import/undo", json=ids).json == {"deleted": 1}
    foreign = new_expense(other_client).json["id"]
    assert client.post("/api/import/undo", json=ids).json == {"deleted": 2}
    assert {e.id for e in Expense.query} == {before, foreign}


@pytest.mark.parametrize(
    "bad",
    [
        {"amount": "-5"},
        {"amount": "99999999999999"},
        {"date": "ayer"},
        {"description": 5},
        {"description": ""},
        {"kind": "transfer"},
        {"category_id": None},
        {"category_id": 999999},
        {"other_account_id": 999999},
        {"other_account_id": "1"},
        {"other_account_id": True},
    ],
)
def test_si_uno_esta_mal_no_se_guarda_ninguno(client, bad):
    response = save(client, [item(client), item(client, **bad)])
    assert response.status_code == 400
    assert response.json["errors"]["rows"].startswith("Movimiento 2")
    assert Expense.query.count() == 0


def test_no_se_puede_usar_lo_de_otra_persona(client, other_client):
    theirs = main_account(other_client)
    assert preview(client, "22/12/2026;a;-1\n", theirs).status_code == 400
    assert save(client, [item(client)], theirs).status_code == 400
    assert save(client, [item(client, category_id=cat(other_client, "Comida"))]).status_code == 400
    assert save(client, [item(client, other_account_id=theirs)]).status_code == 400
    # Tampoco una categoría propia del otro tipo, ni la misma cuenta de los dos lados
    assert save(client, [item(client, category_id=cat(client, "Salario", "income"))]).status_code == 400
    assert save(client, [item(client, other_account_id=main_account(client))]).status_code == 400


def test_tope_de_filas(client, monkeypatch):
    monkeypatch.setitem(quotas.QUOTAS, Expense, (2, "gastos"))
    assert save(client, [item(client)] * 3).status_code == 409
    assert Expense.query.count() == 0
    assert save(client, [item(client)] * 2).status_code == 201


@pytest.mark.parametrize("rows", [None, [], "x", [5], [None]])
def test_listas_raras(client, rows):
    assert save(client, rows).status_code == 400


@pytest.mark.parametrize("ids", [[], {"expense": 5}, {"expense": ["1"]}, {"expense": [True]}, {"income": [2**40]}])
def test_deshacer_con_ids_raros(client, ids):
    assert client.post("/api/import/undo", json=ids).status_code == 400


def test_moneda_extranjera_con_un_solo_pedido_por_moneda(client, app, monkeypatch):
    app.config["EXCHANGE_RATES_ONLINE"] = True
    calls = []

    def fake(url):
        calls.append(url)
        return {"rates": {"2026-09-04": {"EUR": 0.5}, "2026-09-09": {"EUR": 0.8}}}

    monkeypatch.setattr(rates, "_http_get_json", fake)
    euros = add_account(client, "Euros", currency="EUR")
    rows = [
        item(client, amount="10", date="2026-09-06"),
        item(client, amount="10", date="2026-09-10"),
        item(client, amount="10", date="2026-09-10", other_account_id=main_account(client)),
        item(
            client,
            amount="10",
            date="2026-09-10",
            kind="income",
            other_account_id=main_account(client),
        ),
    ]
    calls.clear()  # ver las cuentas pide la cotización de hoy
    saved = save(client, rows, euros)
    assert saved.status_code == 201, saved.json
    assert len(calls) == 1
    assert [str(e.base_amount) for e in Expense.query.order_by(Expense.id)] == ["20.00", "12.50"]
    out, back = Transfer.query.order_by(Transfer.id)
    assert (str(out.amount), str(out.to_amount)) == ("10.00", "12.50")
    assert (str(back.amount), str(back.to_amount)) == ("12.50", "10.00")
    assert ExchangeRate.query.count() == 2


def test_sin_cotizacion_no_se_guarda_nada(client):
    euros = add_account(client, "Euros", currency="EUR")
    response = save(client, [item(client)], euros)
    assert response.status_code == 400 and "cotización" in response.json["errors"]["rows"]


def test_solo_importar_acepta_cuerpos_grandes(client):
    big = [item(client, description="ñ" * 200)] * 400
    assert save(client, big).status_code == 201
    huge = "x" * (MAX_IMPORT_BODY_BYTES + 1)
    assert client.post("/api/import", data=huge).status_code == 413
    assert client.post("/api/expenses", data="x" * 70_000).status_code == 413


@pytest.mark.parametrize("path", ["import/preview", "import", "import/undo"])
def test_piden_sesion(app, path):
    assert app.test_client().post(f"/api/{path}").status_code == 401
