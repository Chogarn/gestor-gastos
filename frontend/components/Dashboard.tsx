"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  Category,
  Granularity,
  PeriodTotals,
  Summary,
  UpcomingItem,
  api,
  isUnauthorized,
} from "@/lib/api";
import { budgetAlerts } from "@/lib/budget";
import { PreviousTotals, previousTotals } from "@/lib/comparison";
import {
  Projection,
  beforeProjectionWindow,
  projectMonth,
  projectionWindowStart,
} from "@/lib/projection";
import { addMonths, currentMonth, formatMonth, todayISO } from "@/lib/dates";
import { card, cardTitle } from "@/lib/styles";
import { useFormatMoney } from "@/lib/user-context";
import { VIEWS, View } from "@/lib/views";
import { DollarIcon, ListIcon, TrendIcon } from "./icons";
import DeltaChip from "./DeltaChip";
import MonthPicker from "./MonthPicker";
import { TabList, TabPanel } from "./Tabs";
import EvolutionChart, { DEFAULT_PERIODS } from "./EvolutionChart";
import BalanceCard from "./BalanceCard";
import QuickAddFab from "./QuickAddFab";
import TransactionModal from "./TransactionModal";
import RecentMovements, { RecentMovement } from "./RecentMovements";
import UpcomingPayments from "./UpcomingPayments";
import CategoryLabel from "./CategoryLabel";
import BudgetAlerts from "./BudgetAlerts";
import { useTabParam } from "@/lib/use-tab-param";

type DashboardTab = "balance" | "evolucion" | "movimientos";
const DASHBOARD_TABS = [
  { value: "balance" as const, label: "Balance", icon: <DollarIcon /> },
  { value: "evolucion" as const, label: "Evolución", icon: <TrendIcon /> },
  { value: "movimientos" as const, label: "Últimos movimientos", icon: <ListIcon /> },
];
const DASHBOARD_TAB_VALUES: readonly DashboardTab[] = DASHBOARD_TABS.map((t) => t.value);

/** Cuántos movimientos se muestran en "últimos movimientos" (de gastos e ingresos juntos) */
const RECENT_COUNT = 6;
/** Días hacia adelante de "Próximos vencimientos" */
const UPCOMING_DAYS = 30;

/** Los `n` más recientes de ambas listas, ya ordenadas por fecha, mezclados por fecha */
function mergeRecent(
  expenses: RecentMovement[],
  incomes: RecentMovement[],
  n: number,
): RecentMovement[] {
  return [...expenses, ...incomes].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, n);
}

/** Cuántas categorías de gasto se listan en "En qué se fue" de la pestaña Balance */
const TOP_CATEGORIES = 3;

/** Página principal: solo lectura. Balance del mes, evolución y últimos movimientos,
 * cada uno detrás de su propia pestaña — nada queda visible de forma persistente. */
export default function Dashboard() {
  const router = useRouter();
  const formatMoney = useFormatMoney();
  const [month, setMonth] = useState(currentMonth);
  const [summary, setSummary] = useState<Summary | null>(null);
  // Mes anterior al elegido, para comparar totales y categorías en la pestaña Balance
  const [comparison, setComparison] = useState<{
    expense: PreviousTotals;
    income: PreviousTotals;
  } | null>(null);
  // La granularidad elegida (resalta el botón al instante) puede no coincidir por un
  // momento con los datos que aún se están pidiendo. `history` guarda ambos juntos y solo
  // se actualiza cuando responde el pedido, para que nunca lleguen a EvolutionChart una
  // granularidad y unos periodos de formatos distintos (eso rompía la página).
  const [pendingGranularity, setPendingGranularity] = useState<Granularity>("month");
  const [history, setHistory] = useState<{ granularity: Granularity; periods: PeriodTotals[] }>({
    granularity: "month",
    periods: [],
  });
  // Solo para el mes en curso (null en otros meses o sin historia suficiente)
  const [projection, setProjection] = useState<Projection | null>(null);
  // Próximos vencimientos: también solo en el mes en curso
  const [upcoming, setUpcoming] = useState<UpcomingItem[]>([]);
  const [recentMovements, setRecentMovements] = useState<RecentMovement[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [quickAdd, setQuickAdd] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useTabParam(DASHBOARD_TAB_VALUES, "balance");
  const tabsId = useId();

  // Botón que abrió el alta rápida (− / + del Balance o el flotante): para devolverle el
  // foco al cerrar el modal
  const quickAddOpenerRef = useRef<HTMLElement | null>(null);

  // Se incrementa tras crear un movimiento, para volver a pedir los datos al backend
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const today = todayISO();
    const isCurrentMonth = month === today.slice(0, 7);
    Promise.all([
      api.summary(month),
      api.history(pendingGranularity, DEFAULT_PERIODS[pendingGranularity], todayISO()),
      // Los más recientes de todo el histórico: no dependen del mes elegido
      api.expenses.list({ limit: RECENT_COUNT }),
      api.incomes.list({ limit: RECENT_COUNT }),
      api.categories(),
      api.expenses.list({ month: addMonths(month, -1) }),
      api.incomes.list({ month: addMonths(month, -1) }),
      // Para la proyección: gastos de los últimos 30 días, y si hay alguno más viejo
      isCurrentMonth
        ? api.expenses.list({ dateFrom: projectionWindowStart(today), dateTo: today })
        : null,
      isCurrentMonth ? api.expenses.list({ dateTo: beforeProjectionWindow(today), limit: 1 }) : null,
      isCurrentMonth ? api.recurring.upcoming(UPCOMING_DAYS) : null,
    ])
      .then(([sum, hist, expenses, incomes, cats, prevExpenses, prevIncomes, recent, older, next]) => {
        if (cancelled) return;
        setUpcoming(next ?? []);
        setSummary(sum);
        setProjection(
          recent && older
            ? projectMonth({
                today,
                spent: Number(sum.total),
                incomes: Number(sum.income_total),
                recent,
                hasOlderHistory: older.length > 0,
              })
            : null,
        );
        setComparison({
          expense: previousTotals(month, prevExpenses),
          income: previousTotals(month, prevIncomes),
        });
        setHistory(hist);
        setRecentMovements(
          mergeRecent(
            expenses.map((e) => ({ ...e, view: "expenses" as const })),
            incomes.map((i) => ({ ...i, view: "incomes" as const })),
            RECENT_COUNT,
          ),
        );
        setCategories(cats);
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
  }, [router, month, pendingGranularity, version]);

  function openQuickAdd(view: View) {
    quickAddOpenerRef.current = document.activeElement as HTMLElement | null;
    setQuickAdd(view);
  }

  function closeQuickAdd() {
    setQuickAdd(null);
    quickAddOpenerRef.current?.focus();
  }

  const expenseTotal = Number(summary?.total ?? 0);
  const topExpenses = (summary?.by_category ?? []).slice(0, TOP_CATEGORIES);
  const alerts = summary ? budgetAlerts(categories, summary.by_category) : [];
  const showProjection = projection != null && projection.daysLeft > 0;
  const showTop = topExpenses.length > 0 && expenseTotal > 0;

  return (
    // En el celular la barra de pestañas está fija abajo: pb-44 deja lugar para ella y
    // para el botón flotante "+" que va encima; sm:pb-28 para la barra flotante (Tabs.tsx)
    <main className="mx-auto w-full max-w-6xl space-y-6 px-6 pt-6 pb-44 sm:pb-28">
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
        label="Secciones del resumen"
        items={DASHBOARD_TABS}
        value={tab}
        onChange={setTab}
      />

      <TabPanel id={tabsId} value="balance" activeValue={tab}>
        <header className="mb-4 flex justify-end">
          <MonthPicker value={month} onChange={setMonth} />
        </header>
        {/* Cada bloque en su propia tarjeta (antes era todo una sola, larga): balance con
            gastos, ingresos y proyección arriba (`BalanceCard`); alertas, "En qué se fue" y
            vencimientos debajo, cada uno aparte */}
        <div className="space-y-6">
        <BalanceCard
          monthLabel={formatMonth(month, { withYear: month.slice(0, 4) !== currentMonth().slice(0, 4) })}
          summary={summary}
          comparison={comparison}
          projection={showProjection ? projection : null}
          onAdd={openQuickAdd}
        />

        {/* Arriba de "En qué se fue": es lo más urgente cuando aparece */}
        <BudgetAlerts alerts={alerts} />

          {/* Las categorías con más gasto del mes: algo útil sin cambiar de página */}
          {showTop && (
            <section className={card}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
                <h2 className={cardTitle}>En qué se fue</h2>
                {comparison && (
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    Variación vs. {comparison.expense.label}
                  </span>
                )}
              </div>
              <ul className="space-y-3 text-sm">
                {topExpenses.map((c) => {
                  const amount = Number(c.total);
                  const pct = Math.round((amount / expenseTotal) * 100);
                  return (
                    <li key={c.category}>
                      {/* Misma fila que la leyenda de la torta: la variación como chip en la
                          misma línea y solo si cambió (antes, una línea "Igual (…)" por fila) */}
                      <div className="flex items-center gap-3">
                        <span className="min-w-0 flex-1 truncate">
                          <CategoryLabel name={c.category} icon={c.icon} />
                        </span>
                        {comparison && (
                          <DeltaChip
                            current={amount}
                            previous={comparison.expense.byCategory.get(c.category_id) ?? 0}
                            upIsGood={false}
                            label={comparison.expense.label}
                          />
                        )}
                        <span className="font-medium tabular-nums">{formatMoney(amount)}</span>
                        <span className="w-9 text-right text-zinc-500 tabular-nums dark:text-zinc-400">
                          {pct}%
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
                      >
                        <div className="h-full rounded-full bg-rose-400 motion-safe:animate-grow motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <Link
                href={VIEWS.expenses.href}
                className="mt-4 inline-block text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Ver todos los gastos →
              </Link>
            </section>
          )}

        <UpcomingPayments items={upcoming} days={UPCOMING_DAYS} />
        </div>
      </TabPanel>

      <TabPanel id={tabsId} value="evolucion" activeValue={tab}>
        <EvolutionChart
          granularity={pendingGranularity}
          onGranularityChange={setPendingGranularity}
          chartGranularity={history.granularity}
          periods={history.periods}
          selectedMonth={month}
          onSelectMonth={setMonth}
        />
      </TabPanel>

      <TabPanel id={tabsId} value="movimientos" activeValue={tab}>
        <RecentMovements items={recentMovements} />
      </TabPanel>

      <QuickAddFab
        label="Añadir movimiento"
        actions={[
          { label: "Nuevo gasto", onSelect: () => openQuickAdd("expenses"), tone: "expense" },
          { label: "Nuevo ingreso", onSelect: () => openQuickAdd("incomes"), tone: "income" },
        ]}
      />

      {quickAdd && (
        <TransactionModal
          view={quickAdd}
          categories={categories.filter((c) => c.kind === VIEWS[quickAdd].kind)}
          editing={null}
          onClose={closeQuickAdd}
          onSaved={() => setVersion((v) => v + 1)}
          onUnauthorized={() => router.replace("/login")}
        />
      )}
    </main>
  );
}
