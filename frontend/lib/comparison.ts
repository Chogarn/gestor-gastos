import { Transaction } from "./api";
import { addMonths, formatMonth, todayISO } from "./dates";

/** Lo que se gastó (o ingresó) en el mes anterior, para comparar con el mes elegido */
export type PreviousTotals = {
  total: number;
  /** Total por `category_id` (las categorías sin movimientos no están) */
  byCategory: Map<number, number>;
  /** Cómo se nombra el tramo comparado: "noviembre" o "1–12 de noviembre" */
  label: string;
};

/**
 * Totales del mes anterior a `month` (`items` = sus movimientos, de un solo tipo). Si
 * `month` es el mes en curso, solo cuenta hasta el mismo día ("1–12 de noviembre"):
 * comparar 12 días de diciembre contra noviembre entero daba siempre una baja engañosa.
 * `/summary` no acepta un rango de días, así que se suma acá a partir de la lista.
 */
export function previousTotals(month: string, items: Transaction[]): PreviousTotals {
  const prevMonth = addMonths(month, -1);
  const [y, m] = prevMonth.split("-").map(Number);
  const daysInPrev = new Date(y, m, 0).getDate();
  const today = todayISO();
  // Día tope dentro del mes anterior, o null si se compara contra el mes completo
  const cutoff =
    month === today.slice(0, 7) && Number(today.slice(8)) < daysInPrev
      ? Number(today.slice(8))
      : null;

  let total = 0;
  const byCategory = new Map<number, number>();
  for (const t of items) {
    if (cutoff != null && Number(t.date.slice(8, 10)) > cutoff) continue;
    const amount = Number(t.base_amount); // en la moneda principal, como /summary
    total += amount;
    byCategory.set(t.category_id, (byCategory.get(t.category_id) ?? 0) + amount);
  }

  const monthName = formatMonth(prevMonth, { withYear: false });
  return { total, byCategory, label: cutoff == null ? monthName : `1–${cutoff} de ${monthName}` };
}
