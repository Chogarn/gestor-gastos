"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  Category,
  Granularity,
  PeriodTotals,
  Summary,
  Transaction,
  api,
  isUnauthorized,
} from "@/lib/api";
import { addMonths, currentMonth, formatMonth, todayISO } from "@/lib/dates";
import { useFormatMoney } from "@/lib/user-context";
import { VIEWS, View } from "@/lib/views";
import { DollarIcon, ListIcon, TrendIcon } from "./icons";
import MonthPicker from "./MonthPicker";
import { TabList, TabPanel } from "./Tabs";
import EvolutionChart, { DEFAULT_PERIODS } from "./EvolutionChart";
import TransactionModal from "./TransactionModal";
import RecentMovements, { RecentMovement } from "./RecentMovements";

type DashboardTab = "balance" | "evolucion" | "movimientos";
const DASHBOARD_TABS = [
  { value: "balance" as const, label: "Balance", icon: <DollarIcon /> },
  { value: "evolucion" as const, label: "Evolución", icon: <TrendIcon /> },
  { value: "movimientos" as const, label: "Últimos movimientos", icon: <ListIcon /> },
];

/** Cuántos movimientos se muestran en "últimos movimientos" (de gastos e ingresos juntos) */
const RECENT_COUNT = 6;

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

/** Totales del mes anterior contra los que se compara, y con qué texto se nombra ese tramo */
type Comparison = { expense: number; income: number; label: string };

/**
 * Totales del mes anterior a `month` para comparar. Si `month` es el mes en curso, solo
 * cuenta hasta el mismo día ("1–12 de noviembre"): comparar 12 días de diciembre contra
 * noviembre entero daba siempre una baja engañosa. `/summary` no acepta un rango de días,
 * así que se suma en el cliente a partir de las listas del mes anterior.
 */
function compareWithPrevious(
  month: string,
  prevExpenses: Transaction[],
  prevIncomes: Transaction[],
): Comparison {
  const prevMonth = addMonths(month, -1);
  const [y, m] = prevMonth.split("-").map(Number);
  const daysInPrev = new Date(y, m, 0).getDate();
  const today = todayISO();
  // Día tope dentro del mes anterior, o null si se compara contra el mes completo
  const cutoff =
    month === today.slice(0, 7) && Number(today.slice(8)) < daysInPrev ? Number(today.slice(8)) : null;
  const sum = (items: Transaction[]) =>
    items
      .filter((t) => cutoff == null || Number(t.date.slice(8, 10)) <= cutoff)
      .reduce((total, t) => total + Number(t.amount), 0);
  const monthName = formatMonth(prevMonth, { withYear: false });
  return {
    expense: sum(prevExpenses),
    income: sum(prevIncomes),
    label: cutoff == null ? monthName : `1–${cutoff} de ${monthName}`,
  };
}

/**
 * "▲ +12% vs. noviembre" para un total comparado con el del mes anterior. Nada si el mes
 * anterior no tuvo movimientos (un % contra 0 no dice nada). `upIsGood` decide el color:
 * que suban los ingresos es bueno, que suban los gastos no.
 */
function MonthDelta({
  current,
  previous,
  label,
  upIsGood,
}: {
  current: number;
  previous: number;
  label: string;
  upIsGood: boolean;
}) {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) {
    return <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Igual que en {label}</p>;
  }
  const good = pct > 0 === upIsGood;
  return (
    <p
      className={`mt-1 text-xs tabular-nums ${
        good ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
      }`}
    >
      <span aria-hidden="true">{pct > 0 ? "▲" : "▼"} </span>
      {pct > 0 ? "+" : "−"}
      {Math.abs(pct)}% vs. {label}
    </p>
  );
}

/** Página principal: solo lectura. Balance del mes, evolución y últimos movimientos,
 * cada uno detrás de su propia pestaña — nada queda visible de forma persistente. */
export default function Dashboard() {
  const router = useRouter();
  const formatMoney = useFormatMoney();
  const [month, setMonth] = useState(currentMonth);
  const [summary, setSummary] = useState<Summary | null>(null);
  // Mes anterior al elegido, solo para comparar totales en la pestaña Balance
  const [comparison, setComparison] = useState<Comparison | null>(null);
  // La granularidad elegida (resalta el botón al instante) puede no coincidir por un
  // momento con los datos que aún se están pidiendo. `history` guarda ambos juntos y solo
  // se actualiza cuando responde el pedido, para que nunca lleguen a EvolutionChart una
  // granularidad y unos periodos de formatos distintos (eso rompía la página).
  const [pendingGranularity, setPendingGranularity] = useState<Granularity>("month");
  const [history, setHistory] = useState<{ granularity: Granularity; periods: PeriodTotals[] }>({
    granularity: "month",
    periods: [],
  });
  const [recentMovements, setRecentMovements] = useState<RecentMovement[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [quickAdd, setQuickAdd] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<DashboardTab>("balance");
  const tabsId = useId();

  // Botones que abren el alta rápida: para devolverles el foco al cerrar el modal
  const addIncomeRef = useRef<HTMLButtonElement>(null);
  const addExpenseRef = useRef<HTMLButtonElement>(null);

  // Se incrementa tras crear un movimiento, para volver a pedir los datos al backend
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.summary(month),
      api.history(pendingGranularity, DEFAULT_PERIODS[pendingGranularity], todayISO()),
      // Los más recientes de todo el histórico: no dependen del mes elegido
      api.expenses.list({ limit: RECENT_COUNT }),
      api.incomes.list({ limit: RECENT_COUNT }),
      api.categories(),
      api.expenses.list({ month: addMonths(month, -1) }),
      api.incomes.list({ month: addMonths(month, -1) }),
    ])
      .then(([sum, hist, expenses, incomes, cats, prevExpenses, prevIncomes]) => {
        if (cancelled) return;
        setSummary(sum);
        setComparison(compareWithPrevious(month, prevExpenses, prevIncomes));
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

  function closeQuickAdd() {
    setQuickAdd(null);
    (quickAdd === "incomes" ? addIncomeRef : addExpenseRef).current?.focus();
  }

  const balance = Number(summary?.balance ?? 0);
  const expenseTotal = Number(summary?.total ?? 0);
  const topExpenses = (summary?.by_category ?? []).slice(0, TOP_CATEGORIES);

  return (
    // pb-28: deja lugar para que la barra de pestañas fija abajo no tape el contenido
    <main className="mx-auto w-full max-w-6xl space-y-6 px-6 pt-6 pb-28">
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
        <section className="rounded-xl border border-zinc-200 p-6 dark:border-zinc-800">
          <div className="text-center">
            <p className="text-sm text-zinc-500 first-letter:uppercase">
              Balance de {formatMonth(month, { withYear: month.slice(0, 4) !== currentMonth().slice(0, 4) })}
            </p>
            <p
              className={`text-4xl font-semibold tabular-nums ${
                balance < 0 ? "text-red-600" : "text-emerald-600"
              }`}
            >
              {formatMoney(balance)}
            </p>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-4 text-center">
            <div>
              <div className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
                <dt className="text-sm text-zinc-500">Gastos</dt>
                <dd>
                  <Link
                    href={VIEWS.expenses.href}
                    title="Ver gastos"
                    className={`text-lg font-medium tabular-nums hover:underline ${VIEWS.expenses.amountClass}`}
                  >
                    {formatMoney(summary?.total ?? 0)}
                  </Link>
                  {summary && comparison && (
                    <MonthDelta
                      current={Number(summary.total)}
                      previous={comparison.expense}
                      label={comparison.label}
                      upIsGood={false}
                    />
                  )}
                </dd>
              </div>
              <button
                ref={addExpenseRef}
                onClick={() => setQuickAdd("expenses")}
                aria-label="Añadir gasto"
                title="Añadir gasto"
                className="mx-auto mt-2 flex size-6 items-center justify-center rounded-full border border-rose-300 text-rose-600 hover:bg-rose-100 dark:border-rose-800 dark:hover:bg-rose-950/40"
              >
                <span aria-hidden="true" className="text-base leading-none">
                  −
                </span>
              </button>
            </div>
            <div>
              <div className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
                <dt className="text-sm text-zinc-500">Ingresos</dt>
                <dd>
                  <Link
                    href={VIEWS.incomes.href}
                    title="Ver ingresos"
                    className={`text-lg font-medium tabular-nums hover:underline ${VIEWS.incomes.amountClass}`}
                  >
                    {formatMoney(summary?.income_total ?? 0)}
                  </Link>
                  {summary && comparison && (
                    <MonthDelta
                      current={Number(summary.income_total)}
                      previous={comparison.income}
                      label={comparison.label}
                      upIsGood
                    />
                  )}
                </dd>
              </div>
              <button
                ref={addIncomeRef}
                onClick={() => setQuickAdd("incomes")}
                aria-label="Añadir ingreso"
                title="Añadir ingreso"
                className="mx-auto mt-2 flex size-6 items-center justify-center rounded-full border border-emerald-300 text-emerald-600 hover:bg-emerald-100 dark:border-emerald-800 dark:hover:bg-emerald-950/40"
              >
                <span aria-hidden="true" className="text-base leading-none">
                  +
                </span>
              </button>
            </div>
          </dl>

          {/* Las categorías con más gasto del mes: llena el hueco que dejaba la tarjeta
              sola en el celular y da algo útil sin cambiar de página. */}
          {topExpenses.length > 0 && expenseTotal > 0 && (
            <div className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
              <h2 className="mb-3 text-sm text-zinc-500">En qué se fue</h2>
              <ul className="space-y-3 text-sm">
                {topExpenses.map((c) => {
                  const amount = Number(c.total);
                  const pct = Math.round((amount / expenseTotal) * 100);
                  return (
                    <li key={c.category}>
                      <div className="flex items-baseline gap-3">
                        <span className="min-w-0 flex-1 truncate">{c.category}</span>
                        <span className="font-medium tabular-nums">{formatMoney(amount)}</span>
                        <span className="w-9 text-right text-zinc-500 tabular-nums dark:text-zinc-400">
                          {pct}%
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
                      >
                        <div className="h-full rounded-full bg-rose-400" style={{ width: `${pct}%` }} />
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
            </div>
          )}
        </section>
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
