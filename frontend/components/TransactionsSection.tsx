"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Account,
  ApiError,
  Category,
  Granularity,
  PeriodTotals,
  Summary,
  Transaction,
  api,
  isUnauthorized,
} from "@/lib/api";
import { PreviousTotals, previousTotals } from "@/lib/comparison";
import { addMonths, currentMonth, todayISO } from "@/lib/dates";
import { EMPTY_FILTERS, TransactionFilters, toListOptions } from "@/lib/transaction-filters";
import { VIEWS, View } from "@/lib/views";
import BudgetsCard from "./BudgetsCard";
import CategoryDonutChart from "./CategoryDonutChart";
import CategoryManager from "./CategoryManager";
import EvolutionChart, { DEFAULT_PERIODS } from "./EvolutionChart";
import { ChartIcon, ListIcon, TagIcon, TargetIcon, TrendIcon } from "./icons";
import MonthPicker from "./MonthPicker";
import InstallmentSection from "./InstallmentSection";
import { useToast } from "./Feedback";
import QuickAddFab from "./QuickAddFab";
import RecurringSection from "./RecurringSection";
import { TabList, TabPanel } from "./Tabs";
import TransactionList from "./TransactionList";
import TransactionModal from "./TransactionModal";
import { useTabParam } from "@/lib/use-tab-param";

type SectionTab = "grafico" | "presupuestos" | "evolucion" | "movimientos" | "categorias";
// Mismas 5 pestañas en gastos e ingresos — "Presupuestos" existe en las dos, pero en
// ingresos solo aloja la sección Recurrentes (los presupuestos en sí son solo de gastos).
const SECTION_TABS = [
  { value: "grafico" as const, label: "Gráfico", icon: <ChartIcon /> },
  { value: "presupuestos" as const, label: "Presupuestos", icon: <TargetIcon /> },
  { value: "evolucion" as const, label: "Evolución", icon: <TrendIcon /> },
  { value: "movimientos" as const, label: "Movimientos", icon: <ListIcon /> },
  { value: "categorias" as const, label: "Categorías", icon: <TagIcon /> },
];
const SECTION_TAB_VALUES: readonly SectionTab[] = SECTION_TABS.map((t) => t.value);

/** Espera tras la última tecla antes de pedir la lista filtrada al backend */
const FILTER_DEBOUNCE_MS = 300;

const primaryButton =
  "rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700";

/**
 * Sección completa de gastos o de ingresos: un botón para agregar un movimiento (en una
 * ventana emergente) y el resto — gráfico por categoría, presupuestos (con Recurrentes
 * adentro), evolución, lista de movimientos y categorías — detrás de la barra de pestañas
 * de `Tabs.tsx`. Ambas secciones son el mismo componente con distinto `view`.
 */
export default function TransactionsSection({ view }: { view: View }) {
  const router = useRouter();
  const config = VIEWS[view];
  const resource = api[view];

  const [month, setMonth] = useState(currentMonth);
  const [categoryFilter, setCategoryFilter] = useState(0); // 0 = todas
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [items, setItems] = useState<Transaction[]>([]);
  // Movimientos borrados que esperan el "Deshacer": se ocultan de la lista al toque, pero el
  // DELETE recién sale cuando el aviso se va (ver `remove`)
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<number>>(new Set());
  const visibleItems = useMemo(
    () => (hiddenIds.size ? items.filter((i) => !hiddenIds.has(i.id)) : items),
    [items, hiddenIds],
  );
  const toast = useToast();
  // `filters` se actualiza en cada tecla (lo que se ve en los campos); `appliedFilters` es
  // la misma copia pero con un retraso, para no pedir la lista al backend por cada letra.
  const [filters, setFilters] = useState<TransactionFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<TransactionFilters>(EMPTY_FILTERS);
  const [filterError, setFilterError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [previous, setPrevious] = useState<PreviousTotals | null>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // Botón que abrió el alta (el de Movimientos o el flotante): recupera el foco al cerrar
  const addOpenerRef = useRef<HTMLElement | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useTabParam(SECTION_TAB_VALUES, "grafico");
  const tabsId = useId();
  // Mismo patrón que Dashboard.tsx: la granularidad elegida puede ir un instante por
  // delante de `history` mientras se pide de nuevo, para no mezclar formatos de periodo.
  const [pendingGranularity, setPendingGranularity] = useState<Granularity>("month");
  const [history, setHistory] = useState<{ granularity: Granularity; periods: PeriodTotals[] }>({
    granularity: "month",
    periods: [],
  });

  // Se incrementa tras cada cambio para volver a pedir los datos al backend
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  const goToLogin = () => router.replace("/login");

  useEffect(() => {
    const timer = setTimeout(() => setAppliedFilters(filters), FILTER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters]);

  // La lista de Movimientos va en su propio efecto: buscar o filtrar no tiene por qué volver
  // a pedir categorías, resumen e historial (y estos no dependen de los filtros).
  useEffect(() => {
    let cancelled = false;
    resource
      .list({ ...toListOptions(appliedFilters, month), categoryId: categoryFilter || undefined })
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setFilterError("");
      })
      .catch((err) => {
        if (cancelled) return;
        if (isUnauthorized(err)) router.replace("/login");
        // 400 = filtro inválido (ej. "desde" posterior a "hasta"): se muestra junto a la lista
        else if (err instanceof ApiError && err.status === 400) {
          setItems([]);
          setFilterError(err.message);
        } else setError("No se pudo conectar con el servidor. ¿Está el backend en marcha?");
      });
    return () => {
      cancelled = true;
    };
  }, [router, resource, month, categoryFilter, appliedFilters, version]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.categories(),
      api.summary(month),
      api.history(pendingGranularity, DEFAULT_PERIODS[pendingGranularity], todayISO()),
      api.accounts.list(),
      // Mes anterior completo: para la variación por categoría del gráfico
      resource.list({ month: addMonths(month, -1) }),
    ])
      .then(([cats, sum, hist, accs, prevItems]) => {
        if (cancelled) return;
        setPrevious(previousTotals(month, prevItems));
        setCategories(cats.filter((c) => c.kind === config.kind));
        setAccounts(accs);
        setSummary(sum);
        setHistory(hist);
        setError("");
      })
      .catch((err) => {
        if (cancelled) return;
        if (isUnauthorized(err)) router.replace("/login");
        else setError("No se pudo conectar con el servidor. ¿Está el backend en marcha?");
      });
    return () => {
      cancelled = true;
    };
  }, [router, resource, config.kind, month, pendingGranularity, version]);

  function openAdd() {
    addOpenerRef.current = document.activeElement as HTMLElement | null;
    setAddOpen(true);
  }

  function closeTransactionModal() {
    if (addOpen) addOpenerRef.current?.focus();
    setAddOpen(false);
    setEditing(null);
  }

  function setHidden(id: number, hidden: boolean) {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  // Borrar con "Deshacer" en vez de preguntar antes: el movimiento desaparece de la lista
  // al toque y el DELETE recién se manda cuando el aviso se va (5 s, ×, otro aviso, cerrar
  // la pestaña). Así deshacer es solo volver a mostrarlo, sin recrear nada en el backend
  // (recrearlo perdería su id y el vínculo con su recurrente). Mientras tanto los totales
  // y gráficos todavía lo cuentan; se actualizan con el `reload()` tras borrarlo de verdad.
  function remove(item: Transaction) {
    setHidden(item.id, true);
    if (editing?.id === item.id) setEditing(null);
    const noun = config.noun.charAt(0).toUpperCase() + config.noun.slice(1);
    toast({
      message: `${noun} "${item.description}" borrado`,
      action: { label: "Deshacer", onClick: () => setHidden(item.id, false) },
      onDismiss: async () => {
        try {
          await resource.remove(item.id);
        } catch (err) {
          setHidden(item.id, false);
          if (isUnauthorized(err)) goToLogin();
          // 409 trae el motivo (p. ej. una cuota suelta, que no se puede borrar)
          else setError(err instanceof ApiError && err.status === 409 ? err.message : "No se pudo borrar");
          return;
        }
        // Queda en `hiddenIds`: ya no vuelve en la lista, y sacarlo antes de que llegue la
        // nueva lo haría aparecer un instante
        reload();
      },
    });
  }

  // Baja exactamente lo que muestra la lista: los filtros ya aplicados (no los que se
  // están tipeando) y la categoría elegida.
  async function exportCsv() {
    setExporting(true);
    try {
      const { blob, filename } = await resource.exportCsv({
        ...toListOptions(appliedFilters, month),
        categoryId: categoryFilter || undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (isUnauthorized(err)) goToLogin();
      else if (err instanceof ApiError && err.status === 400) setFilterError(err.message);
      else setError("No se pudo exportar. Prueba de nuevo en un rato.");
    } finally {
      setExporting(false);
    }
  }

  // Si la categoría borrada era la del filtro activo, se resetea a "Todas" para no
  // quedar filtrando por un id que ya no existe.
  function handleCategoryDeleted(categoryId: number) {
    if (categoryFilter === categoryId) setCategoryFilter(0);
  }

  // Tocar una categoría en la leyenda del gráfico: la lista de Movimientos de ese mes, solo
  // con esa categoría. Se limpian búsqueda y filtros para que cuadre con lo que mostraba el
  // gráfico (que es siempre el mes elegido entero).
  function showCategory(categoryId: number) {
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setCategoryFilter(categoryId);
    setTab("movimientos");
  }

  const byCategory = view === "expenses" ? summary?.by_category : summary?.income_by_category;

  return (
    // En el celular la barra de pestañas está fija abajo: pb-44 deja lugar para ella y
    // para el botón flotante "+" que va encima. Desde sm las pestañas van arriba (Tabs.tsx)
    <main className="mx-auto w-full max-w-6xl space-y-6 px-6 pt-6 pb-44 sm:pb-10">
      <header className="flex flex-wrap items-center justify-end gap-4">
        <MonthPicker value={month} onChange={setMonth} />
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {error}
        </p>
      )}

      <TabList
        id={tabsId}
        label={`Secciones de ${config.listTitle.toLowerCase()}`}
        items={SECTION_TABS}
        value={tab}
        onChange={setTab}
      />

      <TabPanel id={tabsId} value="grafico" activeValue={tab}>
        <CategoryDonutChart
          title={config.chartTitle}
          rows={byCategory ?? []}
          emptyText={config.emptyText}
          emptyAction={{ label: `+ ${config.newTitle}`, onClick: openAdd }}
          categories={categories}
          comparison={
            previous
              ? {
                  previous,
                  upIsGood: view === "incomes",
                  noun: config.listTitle.toLowerCase(),
                }
              : undefined
          }
          onShowCategory={showCategory}
        />
      </TabPanel>

      <TabPanel id={tabsId} value="presupuestos" activeValue={tab}>
        <div className="space-y-6">
          {view === "expenses" && (
            <BudgetsCard
              categories={categories}
              byCategory={byCategory ?? []}
              onChanged={reload}
              onUnauthorized={goToLogin}
            />
          )}
          <div>
            <h2 className="mb-4 font-medium">Recurrentes</h2>
            <RecurringSection view={view} onUnauthorized={goToLogin} />
          </div>
          {view === "expenses" && (
            <div>
              <h2 className="mb-4 font-medium">Cuotas</h2>
              <InstallmentSection
                categories={categories}
                onChanged={reload}
                onUnauthorized={goToLogin}
              />
            </div>
          )}
        </div>
      </TabPanel>

      <TabPanel id={tabsId} value="evolucion" activeValue={tab}>
        <EvolutionChart
          series={view === "expenses" ? "expense" : "income"}
          monthHint="Pulsa un mes para filtrar la lista."
          granularity={pendingGranularity}
          onGranularityChange={setPendingGranularity}
          chartGranularity={history.granularity}
          periods={history.periods}
          selectedMonth={month}
          onSelectMonth={setMonth}
        />
      </TabPanel>

      <TabPanel id={tabsId} value="movimientos" activeValue={tab}>
        {/* En el celular lo reemplaza el botón flotante, que está en todas las pestañas */}
        <div className="mb-4 hidden flex-wrap items-center justify-center gap-2 sm:flex">
          <button onClick={openAdd} className={primaryButton}>
            + {config.newTitle}
          </button>
        </div>
        <TransactionList
          emptyText={config.emptyText}
          items={visibleItems}
          categories={categories}
          accounts={accounts}
          filter={categoryFilter}
          onFilterChange={setCategoryFilter}
          filters={filters}
          onFiltersChange={setFilters}
          month={month}
          filterError={filterError}
          amountClass={config.amountClass}
          onEdit={setEditing}
          onDelete={remove}
          onExport={exportCsv}
          exporting={exporting}
        />
      </TabPanel>

      <TabPanel id={tabsId} value="categorias" activeValue={tab}>
        <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
          <CategoryManager
            kind={config.kind}
            categories={categories}
            onChange={reload}
            onDeleted={handleCategoryDeleted}
            onUnauthorized={goToLogin}
          />
        </section>
      </TabPanel>

      <QuickAddFab
        actions={[{ label: config.newTitle, onSelect: openAdd, tone: config.kind }]}
      />

      {(addOpen || editing) && (
        <TransactionModal
          view={view}
          categories={categories}
          editing={editing}
          onClose={closeTransactionModal}
          onSaved={reload}
          onUnauthorized={goToLogin}
        />
      )}
    </main>
  );
}
