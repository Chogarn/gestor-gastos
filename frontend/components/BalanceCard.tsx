import Link from "next/link";
import { Summary } from "@/lib/api";
import { PreviousTotals } from "@/lib/comparison";
import { Projection } from "@/lib/projection";
import { card } from "@/lib/styles";
import { useFormatMoney } from "@/lib/user-context";
import { VIEWS, View } from "@/lib/views";
import Money from "./Money";
import MonthDelta from "./MonthDelta";

type Props = {
  /** "Diciembre" o "Diciembre de 2025" (ya formateado) */
  monthLabel: string;
  /** `null` en la primera carga */
  summary: Summary | null;
  comparison: { expense: PreviousTotals; income: PreviousTotals } | null;
  /** Solo en el mes en curso y con días por delante (`projectMonth`); si no, `null` */
  projection: Projection | null;
  onAdd: (view: View) => void;
};

/** Botón de alta (solo desde `sm`: en el celular está el flotante, `QuickAddFab`) */
const addButton =
  "hidden items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium sm:flex";

/** Cifra que todavía no llegó: un bloque que late en vez de un "0,00" que después cambia */
function Pending({ className }: { className: string }) {
  return (
    <span role="status" className={`block rounded-md bg-current/10 motion-safe:animate-pulse ${className}`}>
      <span className="sr-only">Cargando…</span>
    </span>
  );
}

/**
 * Tarjeta principal de la pestaña Balance de `/dashboard` (diseño elegido por el usuario,
 * mezcla de "tres cifras" y "barra de flujo"): arriba el balance del mes en un recuadro
 * verde claro (rosado si es negativo) junto a gastos e ingresos con su variación; debajo una
 * barra de cuánto de lo que entró ya se gastó, con la proyección a fin de mes como tramo
 * rayado (antes era una tarjeta aparte). Sin ingresos en el mes no hay contra qué medir:
 * no hay barra y queda solo la línea de la proyección. Sin estado propio (va en un `TabPanel`).
 */
export default function BalanceCard({ monthLabel, summary, comparison, projection, onAdd }: Props) {
  const formatMoney = useFormatMoney();
  const balance = Number(summary?.balance ?? 0);
  const spent = Number(summary?.total ?? 0);
  const income = Number(summary?.income_total ?? 0);
  const negative = balance < 0;

  const hasBar = summary != null && income > 0;
  const spentShare = hasBar ? Math.min(spent / income, 1) : 0;
  const projectedShare = hasBar && projection ? Math.min(projection.expenses / income, 1) : spentShare;
  const extraShare = Math.max(projectedShare - spentShare, 0);
  const over = spent > income;
  const pct = hasBar ? Math.round((spent / income) * 100) : 0;

  const tile = "rounded-lg p-3 sm:p-4";
  const neutralTile = `${tile} bg-zinc-50 dark:bg-zinc-900`;

  return (
    <section className={card}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-[1.3fr_1fr_1fr]">
        <div
          className={`${tile} col-span-2 text-center sm:col-span-1 sm:text-left ${
            negative
              ? "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
              : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          }`}
        >
          <dt className="text-sm first-letter:uppercase">Balance de {monthLabel}</dt>
          <dd className="mt-1 text-3xl font-semibold sm:text-4xl">
            {summary ? <Money value={balance} /> : <Pending className="mx-auto h-9 w-40 sm:mx-0" />}
          </dd>
        </div>

        {(["expenses", "incomes"] as const).map((v) => {
          const isExpense = v === "expenses";
          const amount = isExpense ? spent : income;
          const previous = comparison?.[isExpense ? "expense" : "income"];
          return (
            <div key={v} className={neutralTile}>
              <dt className="text-sm text-zinc-500 dark:text-zinc-400">{isExpense ? "Gastos" : "Ingresos"}</dt>
              <dd>
                {summary ? (
                  <Link
                    href={VIEWS[v].href}
                    title={isExpense ? "Ver gastos" : "Ver ingresos"}
                    className={`text-lg font-medium tabular-nums hover:underline sm:text-xl ${VIEWS[v].amountClass}`}
                  >
                    {formatMoney(amount)}
                  </Link>
                ) : (
                  <Pending className="mt-1 h-6 w-24" />
                )}
                {summary && previous && (
                  <MonthDelta current={amount} previous={previous.total} label={previous.label} upIsGood={!isExpense} />
                )}
              </dd>
            </div>
          );
        })}
      </dl>

      {(hasBar || projection) && (
        <div className="mt-4">
          {hasBar && (
            <div
              role="img"
              aria-label={
                over
                  ? `Gastaste más de lo que entró: ${pct}%`
                  : `Gastado el ${pct}% de lo que entró${projection ? `; a fin de mes, cerca del ${Math.round(projectedShare * 100)}%` : ""}`
              }
              className="flex h-3 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
            >
              <div
                className={`h-full motion-safe:animate-grow motion-safe:transition-[width] motion-safe:duration-500 ${
                  over ? "bg-rose-600" : "bg-rose-500"
                }`}
                style={{ width: `${spentShare * 100}%` }}
              />
              {extraShare > 0 && (
                // Lo que falta gastar según la proyección: rayado, para que se lea como estimado
                <div
                  className="h-full opacity-50"
                  style={{
                    width: `${extraShare * 100}%`,
                    backgroundImage:
                      "repeating-linear-gradient(45deg, var(--color-rose-500) 0 3px, transparent 3px 6px)",
                  }}
                />
              )}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
            {hasBar &&
              (over ? (
                <span className="font-medium text-rose-700 dark:text-rose-400">
                  Te pasaste por <span className="tabular-nums">{formatMoney(spent - income)}</span>
                </span>
              ) : (
                <span>
                  <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-sm bg-rose-500" />
                  Gastado <span className="font-medium tabular-nums">{pct}%</span>{" "}
                  <span className="text-zinc-500 dark:text-zinc-400">de lo que entró</span>
                </span>
              ))}
            {projection && (
              <span>
                {hasBar && (
                  <span
                    aria-hidden="true"
                    className="mr-1.5 inline-block size-2.5 rounded-sm border border-dashed border-rose-500"
                  />
                )}
                <span className="text-zinc-500 dark:text-zinc-400">A fin de mes:</span> gastos{" "}
                <span className="font-medium tabular-nums">~{formatMoney(projection.expenses)}</span>
                {" · "}
                {projection.balance < 0 ? "faltarían " : "te quedan "}
                <span
                  className={`font-medium tabular-nums ${
                    projection.balance < 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  ~{formatMoney(Math.abs(projection.balance))}
                </span>
              </span>
            )}
          </div>

          {projection && (
            // Cómo sale la estimación: plegado, para no sumar ruido a la tarjeta
            <details className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              <summary className="w-fit cursor-pointer hover:text-zinc-700 dark:hover:text-zinc-200">
                ¿Cómo se calcula?
              </summary>
              <p className="mt-1">
                Lo gastado + {formatMoney(projection.dailyAverage)}/día × {projection.daysLeft}{" "}
                {projection.daysLeft === 1 ? "día" : "días"} que {projection.daysLeft === 1 ? "falta" : "faltan"},
                según tus gastos variables de los últimos 30 días. Recurrentes y cuotas del mes ya
                incluidos; los ingresos no se proyectan.
              </p>
            </details>
          )}
        </div>
      )}

      <div className="mt-4 hidden justify-end gap-2 sm:flex">
        <button
          onClick={() => onAdd("expenses")}
          className={`${addButton} border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40`}
        >
          <span aria-hidden="true" className="text-base leading-none">+</span>
          Nuevo gasto
        </button>
        <button
          onClick={() => onAdd("incomes")}
          className={`${addButton} border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-400 dark:hover:bg-emerald-950/40`}
        >
          <span aria-hidden="true" className="text-base leading-none">+</span>
          Nuevo ingreso
        </button>
      </div>
    </section>
  );
}
