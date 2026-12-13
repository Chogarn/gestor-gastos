"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { rateForDisplay, rateFromDisplay, roundRate } from "@/lib/currencies";
import { useFormatMoney } from "@/lib/user-context";

type Props = {
  /** Moneda de la cuenta del movimiento */
  from: string;
  /** Moneda principal del usuario */
  to: string;
  date: string;
  /** Monto escrito (en `from`), para el "≈ 9,00 €" */
  amount: string;
  /** Cotización guardada del movimiento que se edita (si es de la misma moneda): se muestra
   * esa en vez de pedir la del día */
  initialRate?: string;
  className: string;
};

/**
 * Campo de cotización de un movimiento en una cuenta en otra moneda. Arranca con la del día
 * (`GET /api/rates`) y se puede corregir; manda `exchange_rate` en el formulario (campo
 * oculto). Se muestra como se lee una cotización — "1 EUR = 1.850 ARS" — aunque el backend
 * la guarde al revés (ver `rateForDisplay`). Quien lo usa le pone `key` con moneda y fecha:
 * al cambiar alguna se monta de nuevo y vuelve a pedir la del día.
 */
export default function RateField({
  from,
  to,
  date,
  amount,
  initialRate,
  className,
}: Props) {
  const formatMoney = useFormatMoney();
  // null mientras carga; value "" si no hay cotización (hay que escribirla). `exact` es la
  // cotización tal cual vino del backend: se manda esa mientras no se toque el campo (el
  // valor mostrado está redondeado a 4 decimales)
  const [shown, setShown] = useState<Shown | null>(() =>
    initialRate ? toShown(initialRate, from, to) : null,
  );

  useEffect(() => {
    if (initialRate) return;
    let cancelled = false;
    api
      .rate(from, date)
      .then(({ rate }) => {
        if (cancelled) return;
        setShown(rate ? toShown(rate, from, to) : emptyShown(from));
      })
      // Sin sesión u otro error: se pide a mano (al guardar, un 401 se maneja como siempre)
      .catch(() => {
        if (!cancelled) setShown(emptyShown(from));
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, date, initialRate]);

  if (shown === null) {
    return <p className="text-sm text-zinc-500 sm:col-span-2">Buscando la cotización del día…</p>;
  }

  const unit = shown.inverted ? to : from;
  const quote = shown.inverted ? from : to;
  const value = Number(shown.value);
  const stored = shown.exact ?? (value > 0 ? rateFromDisplay(value, shown.inverted) : "");
  const converted = value > 0 && Number(amount) > 0 ? Number(amount) * Number(stored) : null;

  return (
    <div className="grid gap-1 text-sm sm:col-span-2">
      <label className="flex flex-wrap items-center gap-2">
        <span className="shrink-0">Cotización: 1 {unit} =</span>
        <input
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          required
          aria-label={`Cotización: cuántos ${quote} vale 1 ${unit}`}
          value={shown.value}
          onChange={(e) => setShown({ value: e.target.value, inverted: shown.inverted })}
          className={`${className} w-32`}
        />
        <span>{quote}</span>
        {converted !== null && (
          <span className="text-zinc-500 tabular-nums">≈ {formatMoney(converted)}</span>
        )}
      </label>
      <input type="hidden" name="exchange_rate" value={stored} />
      <span className="text-xs text-zinc-500">
        {shown.value === "" && !initialRate
          ? "No se pudo obtener la cotización de ese día: escríbela a mano."
          : "La del día del movimiento; puedes corregirla. Con ella se suma a los totales."}
      </span>
    </div>
  );
}

type Shown = { value: string; inverted: boolean; exact?: string };

function toShown(rate: string, from: string, to: string): Shown {
  const display = rateForDisplay(Number(rate), from, to);
  return { value: String(roundRate(display.value)), inverted: display.inverted, exact: rate };
}

/** Sin cotización: se pide como "1 <principal> = N ARS" si la cuenta está en pesos (que
 * valen mucho menos), y como "1 <cuenta> = N <principal>" en los demás casos */
const emptyShown = (from: string): Shown => ({ value: "", inverted: from === "ARS" });
