import Link from "next/link";
import { BudgetAlert, budgetStatus } from "@/lib/budget";
import { useFormatMoney } from "@/lib/user-context";
import BudgetBar from "./BudgetBar";
import CategoryLabel from "./CategoryLabel";

/**
 * "Alertas de presupuesto" en la pestaña Balance de `/dashboard`: las categorías que ya
 * usaron el 80% o más de su presupuesto en el mes elegido (`budgetAlerts()` en
 * `lib/budget.ts`). No se muestra nada si no hay ninguna. Sin estado propio: va dentro de
 * un `TabPanel`.
 */
export default function BudgetAlerts({ alerts }: { alerts: BudgetAlert[] }) {
  const formatMoney = useFormatMoney();
  if (alerts.length === 0) return null;

  return (
    <div className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
      <h2 className="mb-3 text-sm text-zinc-500">Alertas de presupuesto</h2>
      <ul className="space-y-3 text-sm">
        {alerts.map((a) => {
          const status = budgetStatus(a.spent, a.budget, formatMoney);
          return (
            <li key={a.categoryId}>
              <div className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate">
                  <CategoryLabel name={a.name} icon={a.icon} />
                </span>
                <span className="shrink-0 tabular-nums text-zinc-600 dark:text-zinc-400">
                  {formatMoney(a.spent)} / {formatMoney(a.budget)}
                </span>
              </div>
              <div className="mt-1.5">
                <BudgetBar spent={a.spent} budget={a.budget} label={`Presupuesto de ${a.name}`} />
              </div>
              <p className={`mt-1 text-xs font-medium tabular-nums ${status.className}`}>{status.text}</p>
            </li>
          );
        })}
      </ul>
      <Link
        // Los presupuestos se editan en Cuentas → Presupuestos
        href="/accounts?tab=presupuestos"
        className="mt-4 inline-block text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
      >
        Ver presupuestos →
      </Link>
    </div>
  );
}
