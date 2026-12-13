import { Category, CategoryTotal } from "./api";

/**
 * Estado de un presupuesto mensual según lo gastado: `ok` por debajo del 80%, `warning`
 * desde el 80% y `reached` desde el 100% (llegar justo al tope ya cuenta). Es el criterio
 * de todo lo que lo muestra: las barras (`BudgetBar.tsx`), las alertas del Balance y el
 * aviso al guardar un gasto (`TransactionModal.tsx`). Todo se calcula en el cliente, igual
 * que "gastado vs. presupuesto" en `BudgetsCard.tsx`: no hay endpoint propio.
 */
export type BudgetLevel = "ok" | "warning" | "reached";

/** Desde qué porcentaje del presupuesto se avisa */
export const WARNING_PERCENT = 80;

const RANK: Record<BudgetLevel, number> = { ok: 0, warning: 1, reached: 2 };

export function budgetLevel(spent: number, budget: number): BudgetLevel {
  if (budget <= 0) return "ok";
  // En centavos, para que 40 de 50 sea exactamente el 80% y no 79,999…%
  const spentCents = Math.round(spent * 100);
  const budgetCents = Math.round(budget * 100);
  if (spentCents >= budgetCents) return "reached";
  if (spentCents * 100 >= budgetCents * WARNING_PERCENT) return "warning";
  return "ok";
}

/**
 * El umbral que se acaba de cruzar al pasar de `before` a `after` gastado, o `null` si el
 * estado no subió (un gasto que no cambia de nivel, o que lo baja, no avisa de nuevo).
 */
export function crossedLevel(before: number, after: number, budget: number): BudgetLevel | null {
  const from = budgetLevel(before, budget);
  const to = budgetLevel(after, budget);
  return RANK[to] > RANK[from] ? to : null;
}

export type BudgetAlert = {
  categoryId: number;
  name: string;
  icon: string | null;
  spent: number;
  budget: number;
  level: Exclude<BudgetLevel, "ok">;
  /** gastado / presupuesto (1 = 100%) */
  ratio: number;
};

/**
 * Categorías de gasto con presupuesto que ya pasaron el 80% en el mes de `byCategory`
 * (`summary.by_category`), de la más pasada a la menos.
 */
export function budgetAlerts(categories: Category[], byCategory: CategoryTotal[]): BudgetAlert[] {
  const spentById = new Map(byCategory.map((c) => [c.category_id, Number(c.total)]));
  const alerts: BudgetAlert[] = [];
  for (const c of categories) {
    if (c.kind !== "expense" || c.budget == null) continue;
    const budget = Number(c.budget);
    const spent = spentById.get(c.id) ?? 0;
    const level = budgetLevel(spent, budget);
    if (level === "ok") continue;
    alerts.push({ categoryId: c.id, name: c.name, icon: c.icon, spent, budget, level, ratio: spent / budget });
  }
  return alerts.sort((a, b) => b.ratio - a.ratio);
}

/** Porcentaje entero para mostrar (redondeado hacia abajo: 99,6% no dice "100%") */
export const budgetPercent = (spent: number, budget: number) =>
  budget > 0 ? Math.floor((spent / budget) * 100) : 0;

/**
 * Línea de estado bajo una barra de presupuesto ("Quedan …", "85% usado · quedan …",
 * "Te pasaste por …", "Llegaste al tope") y su clase de color: la usan `BudgetAlerts.tsx` y
 * `BudgetsCard.tsx`.
 */
export function budgetStatus(spent: number, budget: number, formatMoney: (v: number) => string) {
  const level = budgetLevel(spent, budget);
  const over = spent - budget;
  if (level === "reached")
    return {
      level,
      text: over > 0.005 ? `Te pasaste por ${formatMoney(over)}` : "Llegaste al tope",
      className: "text-red-600 dark:text-red-400",
    };
  if (level === "warning")
    return {
      level,
      text: `${budgetPercent(spent, budget)}% usado · quedan ${formatMoney(budget - spent)}`,
      className: "text-amber-700 dark:text-amber-400",
    };
  return { level, text: `Quedan ${formatMoney(budget - spent)}`, className: "text-zinc-500 dark:text-zinc-400" };
}
