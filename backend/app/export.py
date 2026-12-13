"""Exportar gastos/ingresos a CSV (`GET /api/expenses/export`, `GET /api/incomes/export`).

El archivo está pensado para abrirse con doble clic en un Excel en español, sin pasos de
importación:

- UTF-8 con BOM: sin él, Excel en Windows lo lee como ANSI y rompe tildes y eñes.
- Separador `;` y coma decimal: es lo que espera Excel con configuración regional en
  español (con `,` como separador pondría toda la fila en una sola columna).
- Montos sin símbolo ni separador de miles (`42350,50`), para que Excel los tome como
  números y se puedan sumar; la moneda va en el título de la columna. La columna "Monto"
  está en la moneda principal (lo que se suma en los totales); al final van el monto
  original y su moneda, que difieren en los movimientos de cuentas en otra moneda.
- Fechas `dd/mm/aaaa`, que Excel en español reconoce como fecha.

Usa los mismos filtros que el listado (`filtered_transactions`), pero sin límite de filas.
"""

import csv
import io

from flask import Response, g
from sqlalchemy.orm import selectinload

from .filters import filtered_transactions
from .models import EXPENSE, Expense

# Excel interpreta como fórmula una celda que empieza con estos caracteres (inyección CSV:
# una descripción "=HYPERLINK(...)" se ejecutaría al abrir el archivo). Con un apóstrofo
# adelante Excel la muestra como texto. El tab y el retorno de carro también, según OWASP.
_FORMULA_CHARS = ("=", "+", "-", "@", "\t", "\r")


def _safe_text(value):
    value = value or ""
    return "'" + value if value.startswith(_FORMULA_CHARS) else value


def _amount(value):
    """Decimal -> '42350,50' (coma decimal, sin miles, siempre 2 decimales)."""
    return f"{value:.2f}".replace(".", ",")


def _detail(row):
    if getattr(row, "installment_plan_id", None) is not None:
        return f"Cuota {row.installment_number}/{row.installment_plan.installments}"
    if row.recurring_id is not None:
        return "Recurrente"
    return ""


def _filename(kind, args):
    prefix = "gastos" if kind == EXPENSE else "ingresos"
    if month := args.get("month"):
        return f"{prefix}-{month}.csv"
    date_from, date_to = args.get("date_from"), args.get("date_to")
    if date_from or date_to:
        return f"{prefix}-{date_from or 'inicio'}_a_{date_to or 'hoy'}.csv"
    return f"{prefix}-todos.csv"


def transactions_csv(model, kind, args):
    """Respuesta CSV (descarga) con los movimientos de `model` que cumplen los filtros."""
    # Sin `limit`: el export es todo lo que cumple los filtros, no la primera página.
    args = args.copy()
    args.pop("limit", None)

    options = [selectinload(model.category), selectinload(model.account)]
    if model is Expense:
        options.append(selectinload(Expense.installment_plan))
    rows = filtered_transactions(model, args).options(*options).all()

    out = io.StringIO()
    out.write("﻿")
    writer = csv.writer(out, delimiter=";", lineterminator="\r\n")
    writer.writerow(
        [
            "Fecha",
            "Descripción",
            "Categoría",
            "Cuenta",
            f"Monto ({g.user.currency})",
            "Detalle",
            "Monto original",
            "Moneda",
        ]
    )
    for row in rows:
        writer.writerow(
            [
                row.date.strftime("%d/%m/%Y"),
                _safe_text(row.description),
                _safe_text(row.category.name),
                _safe_text(row.account.name),
                _amount(row.base_amount),
                _detail(row),
                _amount(row.amount),
                row.account.currency,
            ]
        )

    return Response(
        out.getvalue(),
        mimetype="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{_filename(kind, args)}"',
            # Datos personales: que ningún proxy ni el navegador los guarden en caché.
            "Cache-Control": "no-store",
        },
    )
