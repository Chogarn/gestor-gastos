"""Leer el resumen de un banco (CSV o Excel) y convertirlo en movimientos.

Sin base de datos: entra el contenido del archivo y salen filas. Cada banco arma el suyo a su
manera, así que se adivina todo lo que se puede (separador, codificación, dónde empieza la
tabla, qué es cada columna, formato de fecha y de número) y, si las columnas no se reconocen,
quien llama se las pide a la persona.

El archivo lo sube cualquiera: hay tope de tamaño, filas, columnas y de lo que ocupa un Excel
descomprimido (un .xlsx es un zip y uno de pocos KB puede inflarse a gigas).
"""

import csv
import io
import re
import unicodedata
import zipfile
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

MAX_FILE_BYTES = 1024 * 1024
MAX_UNZIPPED_BYTES = 25 * 1024 * 1024
MAX_LINES = 1200  # filas del archivo, con encabezados y pies
MAX_BLANK_LINES = 200  # seguidas: ahí se da por terminada la hoja
MAX_MOVEMENTS = 1000
MAX_COLUMNS = 40
MAX_CELL = 300
MAX_AMOUNT = Decimal("9999999999.99")  # Numeric(12, 2)
HEADER_SEARCH_LINES = 40
SAMPLE_LINES = 6

ROLES = ("date", "description", "amount", "debit", "credit")


class StatementError(Exception):
    """El archivo no se puede leer; el mensaje es para mostrar tal cual."""


def plain(text):
    """Minúsculas, sin tildes ni signos, con los espacios juntados."""
    decomposed = unicodedata.normalize("NFKD", str(text).casefold())
    letters = "".join(c if c.isalnum() else " " for c in decomposed if not unicodedata.combining(c))
    return " ".join(letters.split())


# --- Del archivo a una tabla de celdas ---


def _decode(data):
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        encodings = ("utf-16",)
    else:
        encodings = ("utf-8-sig", "cp1252", "latin-1")
    for encoding in encodings:
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise StatementError("No se pudo leer el texto del archivo")


def _parse_csv(text, delimiter):
    rows = []
    try:
        for row in csv.reader(io.StringIO(text, newline=""), delimiter=delimiter):
            if len(rows) >= MAX_LINES:
                raise StatementError(f"El archivo tiene más de {MAX_LINES} filas: divídelo por meses")
            rows.append([cell.strip()[:MAX_CELL] for cell in row[:MAX_COLUMNS]])
    except csv.Error as err:
        raise StatementError("No se pudo leer el CSV: revisa que no esté dañado") from err
    return rows


def _read_csv(data):
    text = _decode(data)
    if "\x00" in text:
        raise StatementError("El archivo no es un CSV ni un Excel (.xlsx)")
    # El separador bueno es el que parte más filas en 3 columnas o más
    best, best_score = [], -1
    for delimiter in (";", ",", "\t", "|"):
        rows = _parse_csv(text, delimiter)
        score = sum(1 for row in rows if len(row) >= 3)
        if score > best_score:
            best, best_score = rows, score
    return best


def _read_xlsx(data):
    # openpyxl usa defusedxml si está instalado (lo está): sin entidades XML maliciosas
    from openpyxl import load_workbook

    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if sum(item.file_size for item in archive.infolist()) > MAX_UNZIPPED_BYTES:
                raise StatementError("El Excel es demasiado grande")
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False)
        sheet = book.worksheets[0]
        # Algunos bancos declaran mal el tamaño de la hoja y se leería una sola celda
        sheet.reset_dimensions()
        rows, blank = [], 0
        for row in sheet.iter_rows(max_col=MAX_COLUMNS, values_only=True):
            if all(cell in (None, "") for cell in row):
                blank += 1
                if blank > MAX_BLANK_LINES:
                    break  # una hoja puede declarar un millón de filas vacías
                continue
            blank = 0
            if len(rows) >= MAX_LINES:
                raise StatementError(f"El archivo tiene más de {MAX_LINES} filas: divídelo por meses")
            rows.append([cell.strip()[:MAX_CELL] if isinstance(cell, str) else cell for cell in row])
        book.close()
        return rows
    except StatementError:
        raise
    except Exception as err:  # openpyxl tira de todo con un archivo dañado o armado a mano
        raise StatementError("No se pudo leer el Excel: revisa que no esté dañado") from err


def read_table(data):
    """Contenido del archivo -> lista de filas (celdas de texto, número o fecha), sin las vacías.
    El formato sale del contenido y no de la extensión: hay bancos que dan un .xls que es HTML."""
    if not data:
        raise StatementError("El archivo está vacío")
    if len(data) > MAX_FILE_BYTES:
        raise StatementError("El archivo pesa más de 1 MB")
    start = data[:512].lstrip(b"\xef\xbb\xbf \r\n\t").lower()
    if start.startswith(b"%pdf"):
        raise StatementError("Los PDF todavía no se pueden importar: descarga el resumen en CSV o Excel")
    if data.startswith(b"\xd0\xcf\x11\xe0") or start.startswith((b"<html", b"<!doctype", b"<table", b"<?xml")):
        raise StatementError(
            "Es un Excel de formato antiguo: ábrelo, guárdalo como .xlsx o CSV y súbelo de nuevo"
        )
    rows = _read_xlsx(data) if data.startswith(b"PK") else _read_csv(data)
    rows = [row for row in rows if any(cell not in (None, "") for cell in row)]
    if not rows:
        raise StatementError("El archivo no tiene datos")
    width = max(len(row) for row in rows)
    rows = [row + [None] * (width - len(row)) for row in rows]
    # Columnas vacías del todo (el Excel siempre trae MAX_COLUMNS)
    used = [i for i in range(width) if any(row[i] not in (None, "") for row in rows)]
    return [[row[i] for i in used] for row in rows]


# --- Qué es cada columna ---

# Del más al menos específico: gana la primera palabra que aparezca en algún encabezado
HEADERS = {
    "date": (
        "fecha operacion", "fecha de operacion", "f operacion", "fecha movimiento", "fecha compra",
        "fecha", "fecha valor", "f valor", "transaction date", "date",
    ),
    "description": (
        "concepto", "descripcion", "detalle", "movimiento", "comercio", "establecimiento",
        "description", "observaciones", "referencia",
    ),
    "amount": ("importe", "monto", "amount", "cantidad"),
    "debit": ("debito", "debitos", "debe", "cargo", "cargos", "egreso", "egresos", "gastos", "salidas", "debit"),
    "credit": (
        "credito", "creditos", "haber", "abono", "abonos", "ingreso", "ingresos", "entradas",
        "deposito", "depositos", "credit",
    ),
}


def _find_column(headers, role, taken):
    """Índice del encabezado que mejor coincide: idéntico, que empieza así o que lo contiene."""
    for matches in (
        lambda header, word: header == word,
        lambda header, word: header.startswith(f"{word} "),
        lambda header, word: f" {word} " in f" {header} ",
    ):
        for word in HEADERS[role]:
            for index, header in enumerate(headers):
                if index not in taken and "saldo" not in header and matches(header, word):
                    return index
    return None


def detect_columns(table):
    """(fila del encabezado, {rol: columna}) o None si no se reconoce ninguno completo."""
    for line, row in enumerate(table[:HEADER_SEARCH_LINES]):
        headers = [plain(cell) if isinstance(cell, str) else "" for cell in row]
        columns, taken = {}, set()
        for role in ROLES:
            index = _find_column(headers, role, taken)
            if index is not None:
                columns[role] = index
                taken.add(index)
        if "amount" in columns:
            columns.pop("debit", None)
            columns.pop("credit", None)
        if {"date", "description"} <= columns.keys() and (
            "amount" in columns or {"debit", "credit"} <= columns.keys()
        ):
            return line, columns
    return None


def sample(table):
    """Títulos y primeras filas, para que la persona diga qué es cada columna. Se muestra desde
    la fila más llena del comienzo, que suele ser el encabezado."""
    head = table[:HEADER_SEARCH_LINES]
    filled = [sum(cell not in (None, "") for cell in row) for row in head]
    start = filled.index(max(filled))
    return [[_show(cell) for cell in row] for row in table[start : start + SAMPLE_LINES]]


def _show(cell):
    if cell is None:
        return ""
    if isinstance(cell, datetime):
        return cell.date().isoformat()
    return str(cell)


# --- Fechas y montos ---

MONTHS = {
    name: number
    for number, names in enumerate(
        (
            ("ene", "jan"), ("feb",), ("mar",), ("abr", "apr"), ("may",), ("jun",),
            ("jul",), ("ago", "aug"), ("sep", "set"), ("oct",), ("nov",), ("dic", "dec"),
        ),
        start=1,
    )
    for name in names
}
YEAR_FIRST = re.compile(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)")
YEAR_LAST = re.compile(r"^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)")
WITH_NAME = re.compile(r"^(\d{1,2})[-/. ]+(?:de )?([a-z]{3})[a-z]*[-/. ]+(?:de )?(\d{4}|\d{2})(?!\d)")
COMPACT = re.compile(r"^(20\d{2})(\d{2})(\d{2})$")


def parse_date(cell, month_first=False):
    """Fecha de una celda, o None si no es una."""
    if isinstance(cell, datetime):
        day = cell.date()
    elif isinstance(cell, date):
        day = cell
    elif isinstance(cell, str) and cell:
        text = cell.strip().lower()
        if match := YEAR_FIRST.match(text) or COMPACT.match(text):
            year, month, number = match.groups()
        elif match := YEAR_LAST.match(text):
            number, month, year = match.groups()
            if month_first:
                number, month = month, number
        elif match := WITH_NAME.match(text):
            number, name, year = match.groups()
            month = MONTHS.get(name, 0)
        else:
            return None
        year = int(year) + (2000 if len(year) == 2 else 0)
        try:
            day = date(year, int(month), int(number))
        except ValueError:
            return None
    else:
        return None
    # Fuera de esto no es la fecha de un movimiento, es otra cosa mal leída
    return day if date(2000, 1, 1) <= day <= date.today() + timedelta(days=366) else None


def _is_month_first(cells):
    """mm/dd en vez de dd/mm: solo si alguna fecha no se puede leer de otra forma."""
    matches = [YEAR_LAST.match(c.strip()) for c in cells if isinstance(c, str)]
    pairs = [(int(m.group(1)), int(m.group(2))) for m in matches if m]
    return any(second > 12 for _, second in pairs) and all(first <= 12 for first, _ in pairs)


# "1.234,56", "1,234,567.8" o "1.234": miles de a tres y, si hay decimales, con el otro signo
GROUPED = re.compile(r"^([1-9]\d{0,2}(?:([.,])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d+))?$")
SIMPLE = re.compile(r"^\d+(?:[.,]\d+)?$")
NOT_NUMBER = re.compile(r"[a-df-z]{4,}", re.IGNORECASE)


def parse_amount(cell):
    """Monto con signo de una celda, o None. Acepta "1.234,56", "1,234.56", "-42,30 €",
    "42,30-", "(42,30)" y "$ 1.234" (tres cifras tras el único separador: son miles)."""
    if isinstance(cell, bool) or cell is None or isinstance(cell, date):
        return None
    if isinstance(cell, (int, float)):
        try:
            value = Decimal(repr(cell))
        except InvalidOperation:
            return None
    else:
        text = str(cell).strip().replace("−", "-").replace("–", "-")
        if not any(c.isdigit() for c in text) or NOT_NUMBER.search(text):
            return None
        negative = "-" in text or (text.startswith("(") and text.endswith(")"))
        # Un punto o coma sueltos al principio son de la moneda ("Rs. 5", "$.5"), no del número
        digits = re.sub(r"[^\d.,]", "", text).strip(".,")
        if grouped := GROUPED.match(digits):
            digits = f"{re.sub('[.,]', '', grouped[1])}.{grouped[3] or 0}"
        elif SIMPLE.match(digits):
            digits = digits.replace(",", ".")
        else:
            return None  # mejor avisar que no se entendió que adivinar un monto
        try:
            value = Decimal(digits)
        except InvalidOperation:
            return None
        value = -value if negative else value
    if not value.is_finite() or abs(value) > MAX_AMOUNT:
        return None
    return value.quantize(Decimal("0.01"))


# --- Movimientos ---


def extract_movements(table, columns, first_line=0, is_card=False, positive=None):
    """Convierte la tabla en movimientos.

    `positive`: qué son los montos positivos de la columna de importe, "income" o "expense"; None
    = deducirlo. Lo normal es que un gasto venga en negativo, pero los resúmenes de tarjeta
    suelen traer las compras en positivo.

    Devuelve (movimientos, filas que parecían movimientos y no se entendieron, `positive`).
    `positive` es None con columnas separadas de débito y crédito: ahí no hay duda.
    """
    lines = table[first_line:]
    month_first = _is_month_first([row[columns["date"]] for row in lines])
    signed, skipped = [], 0
    for row in lines:
        day = parse_date(row[columns["date"]], month_first)
        if "amount" in columns:
            amount = parse_amount(row[columns["amount"]])
        else:
            debit = parse_amount(row[columns["debit"]]) if "debit" in columns else None
            credit = parse_amount(row[columns["credit"]]) if "credit" in columns else None
            amount = -abs(debit) if debit else abs(credit) if credit else None
        if day is None or not amount:
            # Con fecha pero sin monto (o en otra columna, como los dólares de una tarjeta) se
            # avisa; títulos, totales y saldos no tienen fecha y no son movimientos
            skipped += day is not None
            continue
        text = " ".join(_show(row[columns["description"]]).split())[:200]
        signed.append((day, text or "Sin descripción", amount))
    if len(signed) > MAX_MOVEMENTS:
        raise StatementError(f"El archivo tiene más de {MAX_MOVEMENTS} movimientos: divídelo por meses")

    if "amount" not in columns:
        positive = None
        positive_kind = "income"
    else:
        if positive not in ("income", "expense"):
            above = sum(amount > 0 for _, _, amount in signed)
            all_positive = len(signed) > 1 and above == len(signed)
            positive = "expense" if all_positive or (is_card and above * 2 > len(signed)) else "income"
        positive_kind = positive
    other = {"income": "expense", "expense": "income"}[positive_kind]
    movements = [
        {
            "date": day,
            "description": text,
            "amount": abs(amount),
            "kind": positive_kind if amount > 0 else other,
        }
        for day, text, amount in signed
    ]
    return movements, skipped, positive
