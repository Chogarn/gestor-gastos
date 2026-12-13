import { Transaction } from "./api";
import { parseLocalDate } from "./dates";

/** Cuántos días hacia atrás se miran para estimar el gasto diario */
export const PROJECTION_WINDOW_DAYS = 30;

/** Con menos días de historia que esto, la estimación no es confiable y no se muestra */
const MIN_HISTORY_DAYS = 7;

export type Projection = {
  /** Gasto estimado del mes completo */
  expenses: number;
  /** Ingresos del mes (no se proyectan: son irregulares) menos el gasto estimado */
  balance: number;
  /** Gasto variable promedio por día (sin recurrentes ni cuotas) */
  dailyAverage: number;
  /** Días del mes que faltan después de hoy */
  daysLeft: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Primer día (YYYY-MM-DD) de la ventana con la que se calcula el promedio diario */
export function projectionWindowStart(today: string): string {
  const d = parseLocalDate(today);
  d.setDate(d.getDate() - (PROJECTION_WINDOW_DAYS - 1));
  return toISO(d);
}

/** El día anterior a la ventana: para preguntar si hay gastos más viejos que ella */
export function beforeProjectionWindow(today: string): string {
  const d = parseLocalDate(projectionWindowStart(today));
  d.setDate(d.getDate() - 1);
  return toISO(d);
}

/**
 * Proyección a fin del mes en curso: lo gastado hasta ahora + el gasto variable promedio
 * por día × los días que faltan.
 *
 * - `spent` y `incomes` son los totales del mes que da `/summary`. Ya incluyen los
 *   recurrentes y las cuotas del mes, aunque su día no haya llegado: se generan al empezar
 *   el mes (ver backend/app/recurring.py e installments.py). Por eso esos gastos fijos se
 *   excluyen del promedio diario, si no se contarían dos veces.
 * - El promedio sale de los últimos 30 días (`recent`: gastos desde
 *   `projectionWindowStart(today)` hasta hoy), no solo de lo que va del mes: así no se
 *   dispara el día 2 por una sola compra grande. Si no hay gastos anteriores a la ventana
 *   (`hasOlderHistory`: alguien que empezó a usar la app hace poco), se divide por los días
 *   desde su primer gasto, no por 30; con menos de una semana de historia devuelve `null`.
 *   No se usa la fecha de alta del usuario: los datos pueden haberse cargado hacia atrás.
 */
export function projectMonth({
  today,
  spent,
  incomes,
  recent,
  hasOlderHistory,
}: {
  today: string;
  spent: number;
  incomes: number;
  recent: Transaction[];
  /** Si hay algún gasto anterior a la ventana de 30 días */
  hasOlderHistory: boolean;
}): Projection | null {
  const todayDate = parseLocalDate(today);
  const windowStart = projectionWindowStart(today);
  const firstRecent = recent.reduce<string | null>(
    (min, t) => (t.date >= windowStart && (min == null || t.date < min) ? t.date : min),
    null,
  );
  if (!hasOlderHistory && firstRecent == null) return null;
  const from = hasOlderHistory || firstRecent == null ? windowStart : firstRecent;
  const historyDays = Math.round((todayDate.getTime() - parseLocalDate(from).getTime()) / DAY_MS) + 1;
  if (historyDays < MIN_HISTORY_DAYS) return null;

  const variable = recent
    .filter((t) => t.date >= from && t.date <= today && !t.recurring_id && !t.installment)
    .reduce((sum, t) => sum + Number(t.base_amount), 0); // moneda principal, como /summary
  const dailyAverage = variable / historyDays;

  const daysInMonth = new Date(todayDate.getFullYear(), todayDate.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - todayDate.getDate();
  const expenses = spent + dailyAverage * daysLeft;
  return { expenses, balance: incomes - expenses, dailyAverage, daysLeft };
}
