import { addMonths, currentMonth, formatMonth } from "@/lib/dates";

type Props = {
  /** Mes elegido, "YYYY-MM" */
  value: string;
  onChange: (month: string) => void;
};

const arrowClass =
  "flex size-9 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800";

/**
 * Selector de mes: ‹ diciembre de 2026 ›. Reemplaza al `<input type="month">` nativo, que
 * muestra el mes en el idioma del sistema operativo (en inglés en muchas PCs) y no en el de
 * la app. Para saltar a un mes lejano está el gráfico de Evolución (pulsar un punto elige
 * ese mes); "Mes actual" aparece solo cuando se está mirando otro mes.
 */
export default function MonthPicker({ value, onChange }: Props) {
  const today = currentMonth();
  return (
    <div className="flex items-center gap-1">
      {value !== today && (
        <button
          type="button"
          onClick={() => onChange(today)}
          className="mr-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
        >
          Mes actual
        </button>
      )}
      <button
        type="button"
        onClick={() => onChange(addMonths(value, -1))}
        aria-label="Mes anterior"
        title="Mes anterior"
        className={arrowClass}
      >
        <span aria-hidden="true">‹</span>
      </button>
      <p
        aria-live="polite"
        className="min-w-36 text-center text-sm font-medium first-letter:uppercase"
      >
        {formatMonth(value)}
      </p>
      <button
        type="button"
        onClick={() => onChange(addMonths(value, 1))}
        aria-label="Mes siguiente"
        title="Mes siguiente"
        className={arrowClass}
      >
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}
