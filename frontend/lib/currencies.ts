/**
 * Monedas disponibles para elegir en el perfil: solo cambian el símbolo/formato con el que
 * se muestran los montos, no convierten valores ya cargados.
 *
 * Lista curada (no las ~180 de ISO 4217, se puede ampliar). Debe coincidir con `CURRENCIES`
 * en `backend/app/schemas.py`.
 */
export const CURRENCIES = [
  { code: "USD", label: "Dólar estadounidense" },
  { code: "EUR", label: "Euro" },
  { code: "ARS", label: "Peso argentino" },
  { code: "UYU", label: "Peso uruguayo" },
  { code: "MXN", label: "Peso mexicano" },
  { code: "CLP", label: "Peso chileno" },
  { code: "COP", label: "Peso colombiano" },
  { code: "PEN", label: "Sol peruano" },
  { code: "BRL", label: "Real brasileño" },
  { code: "GBP", label: "Libra esterlina" },
] as const;

/** Monedas en que puede estar una cuenta, además de la principal del usuario. Debe coincidir
 * con `ACCOUNT_CURRENCIES` en `backend/app/models.py`. */
export const ACCOUNT_CURRENCIES = ["EUR", "USD", "ARS"] as const;

/** Las de una cuenta nueva: la principal primero (la que se propone por defecto) */
export const accountCurrencies = (main: string) => [
  main,
  ...ACCOUNT_CURRENCIES.filter((c) => c !== main),
];

export const currencyLabel = (code: string) =>
  CURRENCIES.find((c) => c.code === code)?.label ?? code;

/** Qué dólar se usa para convertir entre pesos argentinos y dólares (ver `DOLLAR_TYPES` en
 * `backend/app/models.py`; los valores son los de argentinadatos.com) */
export const DOLLAR_TYPES = [
  { value: "blue", label: "Blue" },
  { value: "oficial", label: "Oficial" },
  { value: "bolsa", label: "MEP" },
  { value: "tarjeta", label: "Tarjeta" },
] as const;

/**
 * Cotización para mostrar y editar en un formulario. El backend la guarda como "cuánto vale
 * 1 de la moneda de la cuenta en la principal" (1 ARS = 0,0005 EUR); cuando eso da menos de
 * 1 se muestra al revés, que es como se lee una cotización (1 EUR = 1.850 ARS).
 */
export function rateForDisplay(rate: number, from: string, to: string) {
  return rate >= 1 || rate <= 0
    ? { value: rate, unit: from, quote: to, inverted: false }
    : { value: 1 / rate, unit: to, quote: from, inverted: true };
}

/** Inverso de `rateForDisplay`: lo escrito en el formulario -> la cotización que guarda el
 * backend (como texto, con hasta 10 decimales). */
export function rateFromDisplay(value: number, inverted: boolean): string {
  const rate = inverted ? 1 / value : value;
  return rate.toFixed(10);
}

/** Número con hasta 4 decimales, para el valor inicial del campo de cotización */
export const roundRate = (value: number) => Math.round(value * 10000) / 10000;
