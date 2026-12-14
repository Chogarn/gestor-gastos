import { Category, CategoryTotal } from "@/lib/api";
import { PreviousTotals } from "@/lib/comparison";
import { useFormatMoney } from "@/lib/user-context";
import { budgetLevel, budgetPercent } from "@/lib/budget";
import BudgetBar from "./BudgetBar";
import MonthDelta from "./MonthDelta";
import EmptyState, { emptyStateAction } from "./EmptyState";
import { ChartIcon } from "./icons";
import CategoryLabel from "./CategoryLabel";

type Props = {
  title: string;
  rows: CategoryTotal[];
  emptyText: string;
  /** Acción del estado vacío (p. ej. abrir "Nuevo gasto"): en la pestaña Gráfico no hay otro
   * botón de alta a la vista en pantallas grandes */
  emptyAction?: { label: string; onClick: () => void };
  /** Para mostrar la barra de presupuesto de cada categoría que tenga uno (solo gastos), y
   * los nombres de las que tuvieron movimientos el mes anterior pero no este */
  categories: Category[];
  /** Mes anterior, para mostrar la variación de cada categoría (si ya cargó) */
  comparison?: {
    previous: PreviousTotals;
    /** true en ingresos (subir es bueno), false en gastos */
    upIsGood: boolean;
    /** En plural y minúscula: "gastos" o "ingresos" */
    noun: string;
  };
  /** Tocar una categoría de la leyenda: abre la pestaña Movimientos filtrada por ella */
  onShowCategory?: (categoryId: number) => void;
};

// Paleta categórica de la skill dataviz (references/palette.md): orden fijo, validada
// contra confusión de color (CVD) — nunca se cicla ni se generan tonos nuevos.
const PALETTE = [
  "#2a78d6", // blue
  "#eb6834", // orange
  "#1baf7a", // aqua
  "#eda100", // yellow
  "#e87ba4", // magenta
  "#008300", // green
  "#4a3aa7", // violet
  "#e34948", // red
] as const;
// Más categorías que colores: las últimas se agrupan en "Otras categorías" (gris neutro,
// no es una identidad propia) en vez de generar un noveno color — regla de la paleta.
const OTHER_COLOR = "#898781";

const SIZE = 160;
const STROKE = 26;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 2; // separador entre porciones (mismo criterio que el resto de los gráficos)

/** Gráfico circular de un desglose por categoría, con leyenda (nombre, monto y %) y, para
 * las categorías con presupuesto, una barra de cuánto se completó (mismo criterio que la
 * pestaña "Presupuestos", ver `BudgetBar.tsx`). */
export default function CategoryDonutChart({
  title,
  rows,
  emptyText,
  emptyAction,
  categories,
  comparison,
  onShowCategory,
}: Props) {
  const formatMoney = useFormatMoney();
  const total = rows.reduce((sum, r) => sum + Number(r.total), 0);
  const budgetById = new Map(
    categories.filter((c) => c.budget != null).map((c) => [c.id, Number(c.budget)]),
  );

  if (rows.length === 0 || total <= 0) {
    return (
      <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
        <EmptyState
          icon={<ChartIcon />}
          title={emptyText}
          description="Cuando haya movimientos en el mes elegido, acá vas a ver cómo se reparten por categoría."
          action={
            emptyAction && (
              <button onClick={emptyAction.onClick} className={emptyStateAction}>
                {emptyAction.label}
              </button>
            )
          }
        />
      </section>
    );
  }

  // Ya llegan ordenadas de mayor a menor (ver `_by_category` en el backend).
  const visible = rows.length > PALETTE.length ? rows.slice(0, PALETTE.length - 1) : rows;
  const rest = rows.length > PALETTE.length ? rows.slice(PALETTE.length - 1) : [];
  const restTotal = rest.reduce((sum, r) => sum + Number(r.total), 0);
  const prevByCategory = comparison?.previous.byCategory;
  const previousOf = (categoryId: number | undefined) =>
    categoryId != null
      ? (prevByCategory?.get(categoryId) ?? 0)
      : // "Otras categorías": lo que esas mismas categorías sumaron el mes anterior
        rest.reduce((sum, r) => sum + (prevByCategory?.get(r.category_id) ?? 0), 0);

  // Categorías con movimientos el mes anterior y ninguno en este: no tienen fila propia,
  // pero que algo haya bajado a 0 también es parte de la comparación.
  const currentIds = new Set(rows.map((r) => r.category_id));
  const gone = comparison
    ? categories
        .filter((c) => !currentIds.has(c.id) && (prevByCategory?.get(c.id) ?? 0) > 0)
        .map((c) => ({ name: c.name, amount: prevByCategory?.get(c.id) ?? 0 }))
        .sort((a, b) => b.amount - a.amount)
    : [];

  const slices = [
    ...visible.map((r, i) => ({
      label: r.category,
      icon: r.icon as string | null,
      amount: Number(r.total),
      color: PALETTE[i],
      categoryId: r.category_id as number | undefined,
    })),
    ...(restTotal > 0
      ? [
          {
            label: "Otras categorías",
            icon: null,
            amount: restTotal,
            color: OTHER_COLOR,
            categoryId: undefined,
          },
        ]
      : []),
  ];

  let offset = 0;
  const arcs = slices.map((s) => {
    const length = Math.max((s.amount / total) * CIRCUMFERENCE - GAP, 0);
    // Redondeado para mostrar: la suma de los % puede no dar 100 exacto, es normal.
    const pct = Math.round((s.amount / total) * 100);
    const arc = { ...s, length, dashoffset: -offset, pct };
    offset += length + GAP;
    return arc;
  });

  return (
    <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
      {/* En pantallas estrechas la leyenda va debajo, a todo el ancho, para que no
          se corten los nombres de categoría. Centrado con un ancho máximo para que no
          quede estirado en tarjetas anchas (la tarjeta ocupa el mismo ancho que el
          resto de la página, ver `TransactionsSection.tsx`). */}
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 sm:flex-row sm:gap-6">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          width={SIZE}
          height={SIZE}
          className="shrink-0"
          role="img"
          aria-label={`${title}: ${formatMoney(total)} en total`}
        >
          {/* Empieza arriba (12 en punto) en vez del 3 en punto por defecto de SVG */}
          <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth={STROKE}
              className="text-zinc-100 dark:text-zinc-800"
            />
            {arcs.map((a) => (
              <circle
                key={a.label}
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke={a.color}
                strokeWidth={STROKE}
                strokeDasharray={`${a.length} ${CIRCUMFERENCE - a.length}`}
                strokeDashoffset={a.dashoffset}
              >
                <title>{`${a.label}: ${formatMoney(a.amount)} · ${a.pct}%`}</title>
              </circle>
            ))}
          </g>
          <text
            x={SIZE / 2}
            y={SIZE / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-current text-sm font-semibold"
          >
            {formatMoney(total)}
          </text>
        </svg>

        <div className="w-full min-w-0 flex-1">
        {comparison && (
          <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
            Variación vs. {comparison.previous.label}
          </p>
        )}
        <ul className="space-y-3 text-sm">
          {arcs.map((a) => {
            const budget = a.categoryId != null ? budgetById.get(a.categoryId) : undefined;
            const categoryId = a.categoryId;
            const rowContent = (
              <>
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: a.color }}
                />
                <span className="min-w-0 flex-1 truncate">
                  <CategoryLabel name={a.label} icon={a.icon} />
                </span>
                <span className="flex shrink-0 items-baseline gap-3">
                  <span className="text-right font-medium tabular-nums">
                    {formatMoney(a.amount)}
                  </span>
                  <span className="w-9 text-right text-zinc-500 tabular-nums dark:text-zinc-400">
                    {a.pct}%
                  </span>
                </span>
              </>
            );
            return (
              <li key={a.label}>
                {/* Toda la fila es el botón. "Otras categorías" mezcla varias, así que no
                    tiene una sola a la que llevar: queda como texto. */}
                {onShowCategory && categoryId != null ? (
                  <button
                    type="button"
                    onClick={() => onShowCategory(categoryId)}
                    title={`Ver los movimientos de ${a.label}`}
                    className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900"
                  >
                    {rowContent}
                    <span aria-hidden="true" className="shrink-0 text-zinc-400">
                      ›
                    </span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">{rowContent}</div>
                )}
                {comparison && (
                  <div className="pl-4.5">
                    <MonthDelta
                      current={a.amount}
                      previous={previousOf(a.categoryId)}
                      label={comparison.previous.label}
                      upIsGood={comparison.upIsGood}
                      showPrevious
                      hideLabel
                      emptyText={`Sin ${comparison.noun} en ese período`}
                    />
                  </div>
                )}
                {/* Sin texto al lado, la barra se confundía con el % del total (una
                    categoría chica con presupuesto chico tenía la barra más larga). */}
                {budget != null && (
                  <div className="mt-1.5 pl-4.5">
                    <BudgetBar spent={a.amount} budget={budget} label={`Presupuesto de ${a.label}`} />
                    <p
                      className={`mt-1 text-xs tabular-nums ${
                        budgetLevel(a.amount, budget) === "reached" ? "text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      {budgetPercent(a.amount, budget)}% del presupuesto de {formatMoney(budget)}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        </div>
      </div>
      {comparison && gone.length > 0 && (
        <p className="mx-auto mt-4 max-w-md border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          Sin {comparison.noun} este mes, pero sí en {comparison.previous.label}:{" "}
          {gone.map((g, i) => (
            <span key={g.name}>
              {i > 0 && ", "}
              {g.name} <span className="tabular-nums">({formatMoney(g.amount)})</span>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
