import { UpcomingItem } from "@/lib/api";
import { parseLocalDate, todayISO } from "@/lib/dates";
import { useFormatMoney } from "@/lib/user-context";
import { VIEWS } from "@/lib/views";

type Props = {
  items: UpcomingItem[];
  /** Días que abarca la lista (para el título) */
  days: number;
};

const weekdayFormat = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "numeric" });

function dayLabel(iso: string, today: string) {
  const diff = Math.round(
    (parseLocalDate(iso).getTime() - parseLocalDate(today).getTime()) / 86_400_000,
  );
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Mañana";
  return weekdayFormat.format(parseLocalDate(iso));
}

/**
 * "Próximos vencimientos" del Balance (solo en el mes en curso): repeticiones de las
 * recurrentes activas y cuotas de hoy a `days` días, de `GET /api/recurring/upcoming`.
 * Totalmente controlado por props (vive dentro de un `TabPanel`, que lo desmonta). Sin
 * vencimientos no se muestra nada.
 */
export default function UpcomingPayments({ items, days }: Props) {
  const formatMoney = useFormatMoney();
  if (items.length === 0) return null;
  const today = todayISO();
  const expenseTotal = items
    .filter((i) => i.kind === "expense")
    // En la moneda principal (estimado con la cotización de hoy en las de otra moneda)
    .reduce((sum, i) => sum + Number(i.base_amount ?? 0), 0);

  return (
    <div className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
      <h2 className="mb-1 text-sm text-zinc-500">Próximos vencimientos</h2>
      <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
        Recurrentes y cuotas de los próximos {days} días
        {expenseTotal > 0 && <> · {formatMoney(expenseTotal)} en gastos</>}
      </p>
      <ul className="space-y-2 text-sm">
        {items.map((item) => {
          const view = item.kind === "expense" ? VIEWS.expenses : VIEWS.incomes;
          return (
            <li
              key={`${item.source}-${item.source_id}-${item.date}`}
              className="flex items-baseline gap-3"
            >
              <span className="w-16 shrink-0 text-xs whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                {dayLabel(item.date, today)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.description}</span>
                <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {item.installment ? `Cuota ${item.installment} · ` : ""}
                  {item.category}
                </span>
              </span>
              <span className={`font-medium tabular-nums ${view.amountClass}`}>
                {formatMoney(item.amount, item.currency)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
