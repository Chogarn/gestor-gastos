type Props = {
  /** 0–100 */
  value: number;
  /** Para lectores de pantalla (ej. "Progreso de Vacaciones") */
  label: string;
  /** Color del arco (clase `stroke-*`) */
  colorClass?: string;
};

const SIZE = 64;
const STROKE = 6;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Anillo de progreso con el porcentaje en el centro (metas de ahorro). El arco se dibuja con
 * `stroke-dasharray`/`stroke-dashoffset` y arranca vacío (`animate-ring`, solo con
 * `motion-safe`); el SVG está girado -90° para que empiece arriba.
 */
export default function ProgressRing({ value, label, colorClass = "stroke-emerald-500" }: Props) {
  const pct = Math.max(0, Math.min(100, value));
  const offset = CIRCUMFERENCE * (1 - pct / 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className="relative size-16 shrink-0"
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full -rotate-90" aria-hidden="true">
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-zinc-100 dark:stroke-zinc-800"
        />
        {/* Con 0% no se dibuja: el extremo redondeado dejaría un punto suelto */}
        {pct > 0 && (
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            style={{ "--ring-empty": CIRCUMFERENCE } as React.CSSProperties}
            className={`${colorClass} motion-safe:animate-ring motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500`}
          />
        )}
      </svg>
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums"
      >
        {Math.floor(pct)}%
      </span>
    </div>
  );
}
