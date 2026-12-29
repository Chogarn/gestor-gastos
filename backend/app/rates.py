"""Cotizaciones entre monedas (multimoneda).

`get_rate(day, from_currency, to_currency, dollar_type)` devuelve cuánto vale 1 unidad de
`from_currency` en `to_currency` ese día (monto_destino = monto_origen × cotización), o
None si no hay forma de saberlo.

Fuentes: APIs públicas y gratuitas, sin clave. Solo se les manda la fecha y las monedas,
nunca datos del usuario.
- Dólar ↔ peso argentino: argentinadatos.com, con el dólar que el usuario eligió en el
  perfil (blue, oficial, MEP o tarjeta), precio de venta.
- Las demás (euro ↔ dólar, etc.): Frankfurter, con las cotizaciones del Banco Central
  Europeo (no tiene el peso argentino).
- Todo pasa por el dólar: euro → peso = (euro → dólar) × (dólar → peso).

Cada cotización obtenida se guarda en `ExchangeRate`, así no se vuelve a pedir. Si la API
no responde, se usa la última guardada para ese par (la del día anterior más cercano, o la
más reciente que haya); si no hay ninguna, None y quien llama decide (las rutas piden
cargarla a mano). Para fechas futuras (cuotas o recurrentes con fecha adelantada) se usa la
de hoy. Con `EXCHANGE_RATES_ONLINE=False` (los tests) nunca se sale a internet.
"""

import json
import urllib.error
import urllib.request
from bisect import bisect_right
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from flask import current_app, g
from sqlalchemy.exc import IntegrityError

from . import db
from .models import ExchangeRate

TIMEOUT_SECONDS = 4
# argentinadatos no publica todos los días (feriados): se prueba hasta 3 días antes
ARGENTINADATOS_LOOKBACK_DAYS = 3
ARGENTINADATOS_URL = (
    "https://api.argentinadatos.com/v1/cotizaciones/dolares/{casa}/{day:%Y/%m/%d}"
)
ARGENTINADATOS_SERIES_URL = "https://api.argentinadatos.com/v1/cotizaciones/dolares/{casa}"
FRANKFURTER_SERIES_URL = (
    "https://api.frankfurter.dev/v1/{first:%Y-%m-%d}..{last:%Y-%m-%d}?base=USD&symbols={quote}"
)
FRANKFURTER_URL = "https://api.frankfurter.dev/v1/{day:%Y-%m-%d}?base={base}&symbols={quote}"

RATE_PRECISION = Decimal("0.0000000001")
CENTS = Decimal("0.01")


class NoData(Exception):
    """La fuente respondió, pero no tiene cotización para ese día o ese par."""


def _http_get_json(url):
    """GET que devuelve el JSON; los tests lo reemplazan para no salir a internet."""
    request = urllib.request.Request(
        url, headers={"Accept": "application/json", "User-Agent": "gestor-gastos"}
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return json.load(response)
    except urllib.error.HTTPError as err:
        if 400 <= err.code < 500:
            raise NoData from err
        raise


def _fetch_dollar_ars(day, casa):
    for offset in range(ARGENTINADATOS_LOOKBACK_DAYS + 1):
        try:
            data = _http_get_json(
                ARGENTINADATOS_URL.format(casa=casa, day=day - timedelta(days=offset))
            )
        except NoData:
            continue
        return Decimal(str(data["venta"]))
    raise NoData


def _fetch_frankfurter(day, base, quote):
    data = _http_get_json(FRANKFURTER_URL.format(day=day, base=base, quote=quote))
    if quote not in data.get("rates", {}):
        raise NoData
    return Decimal(str(data["rates"][quote]))


def _source_down(source):
    return source in g.setdefault("rate_sources_down", set())


def _cached(day, base, quote, source, exact):
    query = ExchangeRate.query.filter_by(base=base, quote=quote, source=source)
    if exact:
        return query.filter_by(day=day).first()
    return (
        query.filter(ExchangeRate.day <= day).order_by(ExchangeRate.day.desc()).first()
        or query.order_by(ExchangeRate.day.desc()).first()
    )


def _store(day, base, quote, source, rate):
    """Guarda la cotización en un savepoint: si otro pedido la guardó a la vez (choca con la
    restricción única), se descarta sin afectar la transacción del pedido actual."""
    try:
        with db.session.begin_nested():
            db.session.add(ExchangeRate(day=day, base=base, quote=quote, source=source, rate=rate))
    except IntegrityError:
        pass


def _lookup(day, base, quote, source, fetch):
    """Cotización `base` → `quote` de una fuente: de la caché, de la API o, si la API no la
    tiene o no responde, la última guardada. None si no hay ninguna."""
    day = min(day, date.today())
    if row := _cached(day, base, quote, source, exact=True):
        return row.rate
    if current_app.config.get("EXCHANGE_RATES_ONLINE", True) and not _source_down(source):
        try:
            rate = fetch(day)
        except NoData:
            rate = None
        except (OSError, ValueError, KeyError, TypeError, InvalidOperation):
            # Sin conexión, timeout o respuesta rara: no se reintenta en este pedido (la
            # generación de recurrentes puede pedir muchas fechas seguidas)
            g.rate_sources_down.add(source)
            rate = None
        if rate is not None and rate > 0:
            rate = rate.quantize(RATE_PRECISION)
            _store(day, base, quote, source, rate)
            return rate
    row = _cached(day, base, quote, source, exact=False)
    return row.rate if row else None


def _usd_to(currency, day, dollar_type):
    """Cuánto vale 1 dólar en `currency`."""
    if currency == "USD":
        return Decimal(1)
    if currency == "ARS":
        source = f"argentinadatos:{dollar_type}"
        return _lookup(day, "USD", "ARS", source, lambda d: _fetch_dollar_ars(d, dollar_type))
    return _lookup(
        day, "USD", currency, "frankfurter", lambda d: _fetch_frankfurter(d, "USD", currency)
    )


def get_rate(day, from_currency, to_currency, dollar_type):
    """Cuánto vale 1 `from_currency` en `to_currency` el día `day` (ver el docstring del
    módulo), o None si no se puede obtener."""
    if from_currency == to_currency:
        return Decimal(1)
    from_usd = _usd_to(from_currency, day, dollar_type)
    to_usd = _usd_to(to_currency, day, dollar_type)
    if not from_usd or not to_usd:
        return None
    return (to_usd / from_usd).quantize(RATE_PRECISION)


def _series_dollar_ars(casa, _first, _last):
    data = _http_get_json(ARGENTINADATOS_SERIES_URL.format(casa=casa))
    return {date.fromisoformat(row["fecha"]): Decimal(str(row["venta"])) for row in data}


def _series_frankfurter(quote, first, last):
    data = _http_get_json(FRANKFURTER_SERIES_URL.format(first=first, last=last, quote=quote))
    return {
        date.fromisoformat(day): Decimal(str(rates[quote])) for day, rates in data["rates"].items()
    }


def preload_rates(days, currencies, dollar_type):
    """Deja guardadas las cotizaciones del dólar en `currencies` de todos esos días con un solo
    pedido por moneda. Para importar un resumen: día por día serían decenas de pedidos seguidos.
    Lo que no se pueda traer lo resuelve después `get_rate()` como siempre."""
    if not current_app.config.get("EXCHANGE_RATES_ONLINE", True):
        return
    today = date.today()
    for currency in set(currencies) - {"USD"}:
        if currency == "ARS":
            source, key, fetch = f"argentinadatos:{dollar_type}", dollar_type, _series_dollar_ars
        else:
            source, key, fetch = "frankfurter", currency, _series_frankfurter
        wanted = {min(day, today) for day in days}
        wanted -= {
            row.day
            for row in ExchangeRate.query.filter(
                ExchangeRate.base == "USD",
                ExchangeRate.quote == currency,
                ExchangeRate.source == source,
                ExchangeRate.day.in_(wanted),
            )
        }
        if len(wanted) < 2 or _source_down(source):
            continue
        # Desde una semana antes: un lunes feriado usa la del viernes
        try:
            series = fetch(key, min(wanted) - timedelta(days=7), max(wanted))
        except NoData:
            continue
        except (OSError, ValueError, KeyError, TypeError, AttributeError, InvalidOperation):
            g.rate_sources_down.add(source)
            continue
        known = sorted(day for day, rate in series.items() if rate > 0)
        for day in wanted:
            position = bisect_right(known, day)
            # Mucho más vieja que el día pedido = la serie no llega hasta ahí
            if position and day - known[position - 1] <= timedelta(days=7):
                rate = series[known[position - 1]].quantize(RATE_PRECISION)
                _store(day, "USD", currency, source, rate)


def to_base(amount, rate):
    """Monto convertido, redondeado al centavo."""
    return (Decimal(amount) * Decimal(rate)).quantize(CENTS, rounding=ROUND_HALF_UP)


def movement_rate(day, account, user):
    """Cotización para un movimiento de `account` en la moneda principal de `user` (1 si
    son la misma), o None si no se puede obtener."""
    if account.currency == user.currency:
        return Decimal(1)
    return get_rate(day, account.currency, user.currency, user.dollar_rate)
