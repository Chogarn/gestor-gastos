/**
 * Variación de una categoría contra el mes anterior, compacta para ir en la misma línea de
 * la fila: solo si cambió ("Igual" no dice nada y ensuciaba las listas) o si es nueva este mes.
 * El tramo comparado ("vs. 1–14 de noviembre") se dice una vez arriba de la lista y acá queda
 * solo para lectores de pantalla. La usan la leyenda de `CategoryDonutChart` y "En qué se fue"
 * del Balance (`Dashboard`).
 */
export default function DeltaChip({
  current,
  previous,
  upIsGood,
  label,
}: {
  current: number;
  previous: number;
  upIsGood: boolean;
  label: string;
}) {
  const chip = "shrink-0 rounded-full px-1.5 py-0.5 text-[11px] leading-none font-medium tabular-nums";
  if (previous <= 0) {
    return (
      <span className={`${chip} bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`}>
        Nueva<span className="sr-only">: sin movimientos en {label}</span>
      </span>
    );
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return null;
  const good = pct > 0 === upIsGood;
  return (
    <span
      className={`${chip} ${
        good
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
          : "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400"
      }`}
    >
      <span aria-hidden="true">{pct > 0 ? "▲" : "▼"}</span>
      {Math.abs(pct)}%<span className="sr-only"> {pct > 0 ? "más" : "menos"} que en {label}</span>
    </span>
  );
}
