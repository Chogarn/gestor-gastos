"""Leer resúmenes de banco: formatos, columnas, fechas y montos (app/statements.py)."""

import io
import zipfile
from datetime import date, datetime
from decimal import Decimal

import pytest
from openpyxl import Workbook

from app import statements
from app.statements import (
    StatementError,
    detect_columns,
    extract_movements,
    parse_amount,
    parse_date,
    read_table,
)


def xlsx(rows):
    book = Workbook()
    for row in rows:
        book.active.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def movements(data, **options):
    table = read_table(data)
    header, columns = detect_columns(table)
    return extract_movements(table, columns, header + 1, **options)


@pytest.mark.parametrize(
    "text,expected",
    [
        ("1.234,56", "1234.56"),
        ("1,234.56", "1234.56"),
        ("-42,30 €", "-42.30"),
        ("42,30-", "-42.30"),
        ("(42,30)", "-42.30"),
        ("−13.99", "-13.99"),
        ("$ 1.234", "1234.00"),
        ("1.234.567", "1234567.00"),
        ("1.234.567,8", "1234567.80"),
        ("0,500", "0.50"),
        ("+1.850,00 EUR", "1850.00"),
        ("- $ 25.000,00", "-25000.00"),
        (-8.4, "-8.40"),
        (1850, "1850.00"),
    ],
)
def test_montos(text, expected):
    assert parse_amount(text) == Decimal(expected)


@pytest.mark.parametrize(
    "cell", ["", None, "abc", "Saldo 25", "99999999999999", float("nan"), True, "1.2,3.4,5"]
)
def test_lo_que_no_es_un_monto(cell):
    assert parse_amount(cell) is None


@pytest.mark.parametrize(
    "cell",
    ["22/12/2026", "22-12-26", "2026-12-22", "22.12.2026 10:35", "20261222", "22 dic 2026",
     "22 de diciembre de 2026", "22-DEC-26", datetime(2026, 12, 22, 9)],
)
def test_fechas(cell):
    assert parse_date(cell) == date(2026, 12, 22)


@pytest.mark.parametrize("cell", ["", None, "32/12/2026", "Total", 46000, "22/12/1890", "1/1/2999"])
def test_lo_que_no_es_una_fecha(cell):
    assert parse_date(cell) is None


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "cp1252", "utf-16"])
def test_csv_con_encabezado_mas_abajo_y_cualquier_codificacion(encoding):
    text = (
        "Movimientos de la cuenta;;;\nTitular;Ana;;\n\n"
        "Fecha;Concepto;Importe;Saldo\n"
        "22/12/2026;PANADERÍA ÑANDÚ;-3,20;1.000,00\n"
        "20/12/2026;NOMINA;1.850,00;1.003,20\n"
        ";Total;1.846,80;\n"
    )
    rows, skipped, positive = movements(text.encode(encoding))
    assert rows == [
        {"date": date(2026, 12, 22), "description": "PANADERÍA ÑANDÚ", "amount": Decimal("3.20"), "kind": "expense"},
        {"date": date(2026, 12, 20), "description": "NOMINA", "amount": Decimal("1850.00"), "kind": "income"},
    ]
    assert (skipped, positive) == (0, "income")


def test_csv_con_comas_dentro_de_comillas():
    rows, *_ = movements(b'Date,Description,Amount\n2026-12-01,"Bar, cafe","-1,234.50"\n')
    assert rows[0]["description"] == "Bar, cafe"
    assert rows[0]["amount"] == Decimal("1234.50")


def test_columnas_separadas_de_debito_y_credito():
    rows, skipped, positive = movements(
        "Fecha,Descripción,Débito,Crédito,Saldo\n"
        "22/12/2026,Super,42.30,0.00,1\n21/12/2026,Sueldo,,1850,2\n20/12/2026,Nada,,,3\n".encode()
    )
    assert [(r["kind"], str(r["amount"])) for r in rows] == [("expense", "42.30"), ("income", "1850.00")]
    assert skipped == 1  # tenía fecha pero ningún importe
    assert positive is None


def test_mes_primero_solo_si_no_hay_otra_forma_de_leerlo():
    head = "Fecha;Concepto;Importe\n"
    rows, *_ = movements(f"{head}12/22/2026;a;-1\n12/03/2026;b;-1\n".encode())
    assert [r["date"] for r in rows] == [date(2026, 12, 22), date(2026, 12, 3)]
    rows, *_ = movements(f"{head}05/11/2026;a;-1\n12/11/2026;b;-1\n".encode())
    assert [r["date"] for r in rows] == [date(2026, 11, 5), date(2026, 11, 12)]


def test_tarjeta_con_las_compras_en_positivo():
    data = "Fecha;Comercio;Importe\n22/12/2026;a;10\n21/12/2026;b;20\n20/12/2026;su pago;-30\n".encode()
    kinds = lambda **o: [r["kind"] for r in movements(data, **o)[0]]  # noqa: E731
    assert kinds(is_card=True) == ["expense", "expense", "income"]
    assert kinds() == ["income", "income", "expense"]
    assert kinds(positive="expense") == ["expense", "expense", "income"]
    # Todo en positivo: aunque no sea una tarjeta, son gastos
    rows, _, positive = movements("Fecha;Concepto;Importe\n22/12/2026;a;10\n21/12/2026;b;20\n".encode())
    assert positive == "expense" and rows[0]["kind"] == "expense"


def test_excel():
    rows, *_ = movements(
        xlsx(
            [
                ["Banco"],
                [],
                [None, "Fecha operación", "Fecha valor", "Concepto", "Importe"],
                [None, datetime(2026, 12, 22), datetime(2026, 12, 23), "Metro", -8.4],
                [None, "21/12/2026", None, "Nómina", "1.850,00"],
            ]
        )
    )
    assert [(r["date"].day, r["kind"], str(r["amount"])) for r in rows] == [
        (22, "expense", "8.40"),
        (21, "income", "1850.00"),
    ]


def test_sin_encabezado_reconocible():
    assert detect_columns(read_table(b"22/12/2026;Super;-5\n21/12/2026;Metro;-3\n")) is None


@pytest.mark.parametrize(
    "data,text",
    [
        (b"", "vacío"),
        (b"\n\n;;\n", "no tiene datos"),
        (b"%PDF-1.7 ...", "PDF"),
        (b"\xd0\xcf\x11\xe0resto", "antiguo"),
        (b"  <html><table>", "antiguo"),
        (b"PK\x03\x04roto", "dañado"),
        (b"a;b\x00;c", "no es un CSV"),
        (b"x" * (statements.MAX_FILE_BYTES + 1), "1 MB"),
        (b"a;b;c\n" * (statements.MAX_LINES + 1), "filas"),
    ],
)
def test_archivos_que_no_sirven(data, text):
    with pytest.raises(StatementError, match=text):
        read_table(data)


def test_excel_que_se_infla_al_descomprimir():
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/worksheets/sheet1.xml", b"0" * (statements.MAX_UNZIPPED_BYTES + 1))
    assert len(out.getvalue()) < 100_000
    with pytest.raises(StatementError, match="demasiado grande"):
        read_table(out.getvalue())


def test_excel_con_entidades_xml_no_se_procesa():
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(xlsx([["Fecha"]]))) as good, zipfile.ZipFile(out, "w") as bad:
        for item in good.namelist():
            content = good.read(item)
            if item == "xl/workbook.xml":
                content = b'<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>'
            bad.writestr(item, content)
    with pytest.raises(StatementError, match="dañado"):
        read_table(out.getvalue())
