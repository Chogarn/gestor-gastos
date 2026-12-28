import Link from "next/link";
import { useId, useState } from "react";
import { Account, Category, Transaction } from "@/lib/api";
import { formatMonth } from "@/lib/dates";
import {
  EMPTY_FILTERS,
  Period,
  TransactionFilters,
  activePanelFilters,
  hasAnyFilter,
} from "@/lib/transaction-filters";
import { useFormatMoney } from "@/lib/user-context";
import TransactionsByDay from "./TransactionsByDay";

type Props = {
  emptyText: string;
  items: Transaction[];
  /** Categorías del mismo tipo que la lista (para el filtro) */
  categories: Category[];
  /** Cuentas del usuario: con más de una se muestran en cada fila y se puede filtrar */
  accounts: Account[];
  filter: number;
  onFilterChange: (categoryId: number) => void;
  /** Búsqueda, período y montos (ver `lib/transaction-filters.ts`) */
  filters: TransactionFilters;
  onFiltersChange: (filters: TransactionFilters) => void;
  /** Mes elegido en el encabezado de la página (para nombrar el período "Mes elegido") */
  month: string;
  /** Error de validación de los filtros devuelto por el backend (ej. "desde" > "hasta") */
  filterError: string;
  /** Color del monto (verde para ingresos, rojo para gastos) */
  amountClass: string;
  onEdit: (item: Transaction) => void;
  onDelete: (item: Transaction) => void;
  /** Baja lo que muestra la lista (mismos filtros) como CSV para Excel */
  onExport: () => void;
  /** Hay una descarga en curso */
  exporting: boolean;
};

const fieldClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-1.5 text-sm dark:border-zinc-700";
const labelClass = "flex flex-col gap-1 text-xs text-zinc-500 dark:text-zinc-400";

export default function TransactionList({
  emptyText,
  items,
  categories,
  accounts,
  filter,
  onFilterChange,
  filters,
  onFiltersChange,
  month,
  filterError,
  amountClass,
  onEdit,
  onDelete,
  onExport,
  exporting,
}: Props) {
  const formatMoney = useFormatMoney();
  const panelId = useId();
  const panelCount = activePanelFilters(filters);
  // Abierto de entrada si ya hay filtros del panel puestos (ej. al volver a la pestaña)
  const [panelOpen, setPanelOpen] = useState(panelCount > 0);
  const set = (patch: Partial<TransactionFilters>) => onFiltersChange({ ...filters, ...patch });
  const filtering = hasAnyFilter(filters) || filter !== 0;
  // En la moneda principal, como los demás totales
  const total = items.reduce((sum, t) => sum + Number(t.base_amount), 0);

  const periodText =
    filters.period === "all"
      ? "en todos los meses"
      : filters.period === "range"
        ? "en el rango elegido"
        : `en ${formatMonth(month)}`;

  return (
    <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={filters.q}
          onChange={(e) => set({ q: e.target.value })}
          placeholder="Buscar por descripción o categoría"
          aria-label="Buscar movimientos"
          maxLength={100}
          className={`${fieldClass} min-w-0 flex-1 basis-56`}
        />
        <select
          value={filter}
          onChange={(e) => onFilterChange(Number(e.target.value))}
          aria-label="Filtrar por categoría"
          className={fieldClass}
        >
          <option value={0}>Todas las categorías</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setPanelOpen((o) => !o)}
          aria-expanded={panelOpen}
          aria-controls={panelId}
          className={`${fieldClass} font-medium hover:bg-zinc-50 dark:hover:bg-zinc-900 ${
            panelCount > 0 ? "border-emerald-500 text-emerald-700 dark:border-emerald-600 dark:text-emerald-400" : ""
          }`}
        >
          Filtros{panelCount > 0 ? ` (${panelCount})` : ""}
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={exporting || items.length === 0}
          title="Baja lo que ves en la lista, con los filtros puestos, para abrir en Excel"
          className={`${fieldClass} font-medium hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-zinc-900`}
        >
          {exporting ? "Exportando…" : "Exportar CSV"}
        </button>
        <Link
          href="/import"
          title="Carga de una vez los movimientos del resumen de tu banco"
          className={`${fieldClass} font-medium hover:bg-zinc-50 dark:hover:bg-zinc-900`}
        >
          Importar
        </Link>
      </div>

      {panelOpen && (
        <div
          id={panelId}
          className="mb-3 grid grid-cols-2 gap-3 rounded-lg bg-zinc-50 p-3 sm:grid-cols-4 dark:bg-zinc-900"
        >
          <label className={`${labelClass} col-span-2`}>
            Período
            <select
              value={filters.period}
              onChange={(e) => set({ period: e.target.value as Period })}
              className={fieldClass}
            >
              <option value="month">Mes elegido ({formatMonth(month)})</option>
              <option value="all">Todos los meses</option>
              <option value="range">Rango de fechas</option>
            </select>
          </label>
          {filters.period === "range" && (
            <>
              <label className={labelClass}>
                Desde
                <input
                  type="date"
                  value={filters.dateFrom}
                  max={filters.dateTo || undefined}
                  onChange={(e) => set({ dateFrom: e.target.value })}
                  className={fieldClass}
                />
              </label>
              <label className={labelClass}>
                Hasta
                <input
                  type="date"
                  value={filters.dateTo}
                  min={filters.dateFrom || undefined}
                  onChange={(e) => set({ dateTo: e.target.value })}
                  className={fieldClass}
                />
              </label>
            </>
          )}
          {accounts.length > 1 && (
            <label className={`${labelClass} col-span-2`}>
              Cuenta
              <select
                value={filters.accountId}
                onChange={(e) => set({ accountId: Number(e.target.value) })}
                className={fieldClass}
              >
                <option value={0}>Todas las cuentas</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={labelClass}>
            Monto mínimo
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={filters.minAmount}
              onChange={(e) => set({ minAmount: e.target.value })}
              className={fieldClass}
            />
          </label>
          <label className={labelClass}>
            Monto máximo
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={filters.maxAmount}
              onChange={(e) => set({ maxAmount: e.target.value })}
              className={fieldClass}
            />
          </label>
        </div>
      )}

      {filterError ? (
        <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-400">
          {filterError}
        </p>
      ) : (
        filtering && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <p aria-live="polite" className="text-zinc-500 dark:text-zinc-400">
              {items.length === 1 ? "1 movimiento" : `${items.length} movimientos`} {periodText}
              {items.length > 0 && (
                <>
                  {" · "}
                  <span className={`font-medium tabular-nums ${amountClass}`}>{formatMoney(total)}</span>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                onFiltersChange(EMPTY_FILTERS);
                onFilterChange(0);
              }}
              className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Limpiar filtros
            </button>
          </div>
        )
      )}

      <TransactionsByDay
        items={items}
        emptyText={filtering ? "Ningún movimiento coincide con la búsqueda." : emptyText}
        amountClass={amountClass}
        showAccount={accounts.length > 1}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </section>
  );
}
