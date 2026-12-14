import { budgetLevel } from "@/lib/budget";

type Props = {
  spent: number;
  budget: number;
  /** Describe qué presupuesto es, para lectores de pantalla (ej. "Presupuesto de Comida") */
  label?: string;
  /** Más fina (1px menos), para ir debajo de una fila de lista sin robarle protagonismo */
  thin?: boolean;
};

/** Barra fina de progreso de un presupuesto: verde por debajo del 80%, ámbar desde el 80%
 * y roja desde el 100% (`budgetLevel` en `lib/budget.ts`) — mismo criterio en todos los lugares que la usan (`BudgetsCard.tsx`,
 * la pestaña "Presupuestos"; `CategoryDonutChart.tsx`, la pestaña "Gráfico"; `BudgetAlerts.tsx`,
 * el Balance). */
export default function BudgetBar({ spent, budget, label, thin = false }: Props) {
  const pct = Math.min((spent / budget) * 100, 100);
  const level = budgetLevel(spent, budget);
  const color = level === "reached" ? "bg-red-500" : level === "warning" ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(Math.min((spent / budget) * 100, 999))}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`${thin ? "h-1" : "h-1.5"} w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800`}
    >
      <div className={`h-full rounded-full motion-safe:animate-grow motion-safe:transition-[width] motion-safe:duration-500 ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
