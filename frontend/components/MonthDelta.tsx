import { useFormatMoney } from "@/lib/user-context";

type Props = {
  current: number;
  previous: number;
  /** Tramo con el que se compara, de `previousTotals` ("noviembre", "1–12 de noviembre") */
  label: string;
  /** Que suban los ingresos es bueno (verde); que suban los gastos, no (rojo) */
  upIsGood: boolean;
  /** Agrega el monto anterior entre paréntesis (en las filas por categoría) */
  showPrevious?: boolean;
  /** No muestra "vs. noviembre" (queda solo para lectores de pantalla): para listas donde el
   * tramo comparado ya se dice una vez arriba */
  hideLabel?: boolean;
  /** Texto si el mes anterior no tuvo nada (ej. "Sin gastos en noviembre"); sin él, no se
   * muestra nada: un % contra 0 no dice nada */
  emptyText?: string;
};

/** "▲ +12% vs. noviembre" para un total comparado con el del mes anterior. */
export default function MonthDelta({
  current,
  previous,
  label,
  upIsGood,
  showPrevious = false,
  hideLabel = false,
  emptyText,
}: Props) {
  const formatMoney = useFormatMoney();
  const neutral = "mt-1 text-xs text-zinc-500 dark:text-zinc-400";

  if (previous <= 0) {
    return emptyText ? <p className={neutral}>{emptyText}</p> : null;
  }
  const previousText = showPrevious ? ` (${formatMoney(previous)})` : "";
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) {
    return (
      <p className={neutral}>
        Igual
        <span className={hideLabel ? "sr-only" : undefined}> que en {label}</span>
        {previousText}
      </p>
    );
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
      {Math.abs(pct)}%
      <span className={hideLabel ? "sr-only" : undefined}> vs. {label}</span>
      {previousText && <span className="text-zinc-500 dark:text-zinc-400">{previousText}</span>}
    </p>
  );
}
