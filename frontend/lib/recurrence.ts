import type { Frequency, RecurringInput, RecurringTransaction } from "./api";
import { parseLocalDate, todayISO } from "./dates";

// Lunes = 0, igual que `date.weekday()` en el backend (app/schedule.py)
export const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: "Cada semana",
  monthly: "Cada mes",
  yearly: "Cada año",
};

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Inicio por defecto de una recurrente nueva, igual que `default_start` del backend: el
 * comienzo del período actual (lunes de esta semana, o día 1 de este mes), así la
 * repetición de ahora se genera al crearla. */
export function defaultStart(frequency: Frequency, today = todayISO()): string {
  const d = parseLocalDate(today);
  if (frequency === "weekly") {
    const weekday = (d.getDay() + 6) % 7; // getDay(): domingo = 0
    d.setDate(d.getDate() - weekday);
  } else {
    d.setDate(1);
  }
  return toISO(d);
}

/** "Cada mes, el 15" / "Cada semana, los viernes" / "Cada año, el 10 de marzo" */
export function describeSchedule(r: RecurringTransaction): string {
  if (r.frequency === "weekly" && r.day_of_week !== null) {
    const day = WEEKDAYS[r.day_of_week];
    // "los sábados"/"los domingos"; los demás no cambian en plural
    return `Cada semana, los ${day.endsWith("o") ? `${day}s` : day}`;
  }
  if (r.frequency === "yearly" && r.month_of_year !== null) {
    return `Cada año, el ${r.day_of_month} de ${MONTHS[r.month_of_year - 1]}`;
  }
  return `Cada mes, el ${r.day_of_month}`;
}

/** "hasta el 31/12/2027" / "12 veces" / "" (sin fin) */
export function describeEnd(r: RecurringTransaction): string {
  if (r.end_date) return `hasta el ${parseLocalDate(r.end_date).toLocaleDateString("es")}`;
  if (r.max_occurrences) return `${r.max_occurrences} ${r.max_occurrences === 1 ? "vez" : "veces"}`;
  return "";
}

/** Los datos de una plantilla tal como los espera la API (para pausar/reanudar sin tocar
 * nada más: mandar todo, o la frecuencia y la cuenta volverían a sus valores por defecto). */
export function toRecurringInput(r: RecurringTransaction): RecurringInput {
  return {
    kind: r.kind,
    amount: r.amount,
    description: r.description,
    category_id: r.category_id,
    frequency: r.frequency,
    day_of_month: r.day_of_month,
    day_of_week: r.day_of_week,
    month_of_year: r.month_of_year,
    start_date: r.start_date,
    end_date: r.end_date,
    max_occurrences: r.max_occurrences,
    active: r.active,
    account_id: r.account_id,
  };
}
