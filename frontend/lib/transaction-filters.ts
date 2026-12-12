import { ListOptions } from "./api";

/** Qué período abarca la lista de Movimientos */
export type Period = "month" | "all" | "range";

/** Filtros de la pestaña Movimientos (además del de categoría, que ya existía aparte) */
export type TransactionFilters = {
  q: string;
  /** "month" = el mes elegido arriba; "all" = todo el histórico; "range" = desde/hasta */
  period: Period;
  dateFrom: string;
  dateTo: string;
  minAmount: string;
  maxAmount: string;
  /** 0 = todas las cuentas */
  accountId: number;
};

export const EMPTY_FILTERS: TransactionFilters = {
  q: "",
  period: "month",
  dateFrom: "",
  dateTo: "",
  minAmount: "",
  maxAmount: "",
  accountId: 0,
};

/** Cuántos filtros del panel "Filtros" están puestos (la búsqueda de texto va aparte, a la vista) */
export const activePanelFilters = (f: TransactionFilters) =>
  (f.period !== "month" ? 1 : 0) +
  (f.minAmount ? 1 : 0) +
  (f.maxAmount ? 1 : 0) +
  (f.accountId ? 1 : 0);

export const hasAnyFilter = (f: TransactionFilters) =>
  f.q.trim() !== "" || activePanelFilters(f) > 0;

/** Filtros de la UI -> parámetros de `api.expenses.list` / `api.incomes.list` */
export function toListOptions(f: TransactionFilters, month: string): ListOptions {
  return {
    month: f.period === "month" ? month : undefined,
    dateFrom: f.period === "range" ? f.dateFrom || undefined : undefined,
    dateTo: f.period === "range" ? f.dateTo || undefined : undefined,
    q: f.q.trim() || undefined,
    minAmount: f.minAmount || undefined,
    maxAmount: f.maxAmount || undefined,
    accountId: f.accountId || undefined,
  };
}
