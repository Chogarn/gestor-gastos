import { BankIcon, CardIcon, CashIcon, WalletIcon } from "./icons";

// Dibujos de la portada, hechos con HTML/SVG (sin imágenes: siguen al tema claro/oscuro y no
// pesan). Son datos inventados, pero coherentes entre sí: entran 2.400 €, se gastan 1.250 €
// (la suma de CATEGORIES) y quedan 1.150 €. Si cambias uno, revisa los demás.

/** Los colores son los primeros de la paleta de `CategoryDonutChart`, en el mismo orden. */
const CATEGORIES = [
  { icon: "🏠", name: "Hogar", amount: 690, color: "#2a78d6" },
  { icon: "🍔", name: "Comida", amount: 312, color: "#eb6834" },
  { icon: "🎬", name: "Ocio", amount: 96, color: "#1baf7a" },
  { icon: "🚌", name: "Transporte", amount: 84, color: "#eda100" },
  { icon: "📦", name: "Otros", amount: 68, color: "#e87ba4" },
];
const TOTAL = CATEGORIES.reduce((sum, c) => sum + c.amount, 0);

const RADIUS = 40;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Porción de la torta: largo del arco y dónde empieza */
const ARCS = CATEGORIES.map((c, i) => ({
  ...c,
  length: (c.amount / TOTAL) * CIRCUMFERENCE,
  start: (CATEGORIES.slice(0, i).reduce((sum, p) => sum + p.amount, 0) / TOTAL) * CIRCUMFERENCE,
}));

function LogoMark({ className }: { className: string }) {
  return (
    <span
      className={`flex items-center justify-center bg-emerald-600 font-bold text-white ${className}`}
    >
      $
    </span>
  );
}

/** Mismos degradados que las tarjetas de /accounts (`KIND_STYLE` en `AccountsView`). `place`
 * la ubica detrás del teléfono; `--fan-x` es de dónde sale al abrirse el abanico. */
const ACCOUNTS = [
  {
    name: "Banco",
    amount: "2.140 €",
    Icon: BankIcon,
    place: "from-sky-700 to-blue-900 top-16 -ml-62 lg:-ml-72 -rotate-12 [--fan-x:7rem]",
  },
  {
    name: "Billetera virtual",
    amount: "320 €",
    Icon: WalletIcon,
    place: "from-violet-700 to-indigo-900 top-10 ml-8 lg:ml-12 rotate-10 items-end [--fan-x:-7rem]",
  },
  {
    name: "Efectivo",
    amount: "85 €",
    Icon: CashIcon,
    place: "from-teal-600 to-teal-900 top-76 -ml-64 lg:-ml-74 -rotate-5 [--fan-x:7rem]",
  },
  {
    name: "Tarjeta",
    amount: "-240 €",
    Icon: CardIcon,
    place: "from-zinc-700 to-zinc-900 top-72 ml-10 lg:ml-14 rotate-7 items-end [--fan-x:-7rem]",
  },
];

/** La pestaña Balance en un teléfono, con las cuentas en abanico detrás. */
export function PhoneArt() {
  const tile = "rounded-lg bg-zinc-100 p-2.5 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400";
  const box = "m-3 rounded-xl border border-zinc-200 bg-background p-3 dark:border-zinc-800";
  return (
    // Más bajo que el teléfono en pantallas chicas: la portada lo corta por abajo
    <div aria-hidden="true" className="relative h-117 sm:h-150">
      {ACCOUNTS.map(({ name, amount, Icon, place }) => (
        <div
          key={name}
          className={`absolute left-1/2 flex h-36 w-54 flex-col justify-between rounded-2xl bg-linear-to-br p-3.5 text-white shadow-xl motion-safe:animate-fan lg:w-60 ${place}`}
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <Icon />
            {name}
          </span>
          <span className="text-2xl font-semibold tracking-tight tabular-nums">{amount}</span>
        </div>
      ))}

      <div className="absolute top-3 left-1/2 -ml-37 w-74 overflow-hidden rounded-[2.75rem] border-[9px] border-zinc-900 bg-page text-[0.8125rem] text-foreground shadow-2xl ring-1 ring-zinc-600">
        <div className="flex items-center gap-2 border-b border-zinc-200 bg-background px-4 pt-4 pb-3 font-semibold dark:border-zinc-800">
          <LogoMark className="size-6 rounded-md text-sm" />
          Gestor de gastos
        </div>
        <div className={box}>
          <div className="rounded-lg bg-emerald-50 p-3 text-center text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            Balance del mes
            <p className="text-3xl font-semibold tracking-tight">1.150 €</p>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className={tile}>
              Gastos
              <p className="text-base font-medium text-rose-600 dark:text-rose-400">1.250 €</p>
            </div>
            <div className={tile}>
              Ingresos
              <p className="text-base font-medium text-emerald-700 dark:text-emerald-400">
                2.400 €
              </p>
            </div>
          </div>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div className="w-[52%] bg-rose-500" />
            <div className="w-[14%] bg-[repeating-linear-gradient(45deg,var(--color-rose-500)_0_3px,transparent_3px_6px)] opacity-50" />
          </div>
          <p className="mt-2">
            Gastado <b className="font-semibold">52%</b> de lo que entró
          </p>
        </div>
        <div className={box}>
          <p className="font-semibold">En qué se fue</p>
          {CATEGORIES.slice(0, 3).map((c) => (
            <div key={c.name} className="mt-2.5">
              <p className="flex justify-between">
                <span>
                  {c.icon} {c.name}
                </span>
                <span className="font-medium tabular-nums">{c.amount} €</span>
              </p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-rose-400"
                  style={{ width: `${(c.amount / TOTAL) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-around border-t border-zinc-200 bg-background pt-2.5 pb-5 text-[0.6875rem] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">Balance</span>
          <span>Evolución</span>
          <span>Movimientos</span>
        </div>
      </div>
    </div>
  );
}

/** Torta de gastos por categoría, con su leyenda. */
export function CategoriesArt() {
  return (
    <div className="grid items-center gap-7 sm:grid-cols-[minmax(0,13rem)_1fr]">
      <div className="relative mx-auto w-52 max-w-full">
        <svg viewBox="0 0 100 100" className="w-full -rotate-90" aria-hidden="true">
          {ARCS.map((a) => (
            <circle
              key={a.name}
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              stroke={a.color}
              strokeWidth="17"
              strokeDasharray={`${a.length - 1} ${CIRCUMFERENCE}`}
              strokeDashoffset={-a.start}
            />
          ))}
        </svg>
        <p className="absolute inset-0 flex items-center justify-center text-2xl font-semibold tracking-tight">
          1.250 €
        </p>
      </div>
      <ul className="space-y-2 font-medium">
        {CATEGORIES.map((c) => (
          <li key={c.name} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-3 rounded-full"
              style={{ backgroundColor: c.color }}
            />
            <span aria-hidden="true">{c.icon}</span>
            {c.name}
            <span className="ml-auto tabular-nums">{c.amount} €</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Presupuesto a punto de alcanzarse. */
export function BudgetArt() {
  return (
    <div>
      <p className="text-6xl font-bold tracking-tighter">85%</p>
      <div aria-hidden="true" className="my-3 h-5 overflow-hidden rounded-full bg-amber-950/15">
        <div className="h-full w-[85%] rounded-full bg-amber-700" />
      </div>
      <p>
        <span aria-hidden="true">🍔</span> Comida: quedan 53&nbsp;€
      </p>
    </div>
  );
}

/** Cuotas pagadas y pendientes, y un gasto fijo. */
export function InstallmentsArt() {
  return (
    <div>
      <div aria-hidden="true" className="grid grid-cols-6 gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <span
            key={n}
            className={`h-16 rounded-md border-2 border-rose-950 ${n <= 3 ? "bg-rose-950" : ""}`}
          />
        ))}
      </div>
      <p className="mt-3">
        <span aria-hidden="true">💻</span> Notebook: 3 de 6 cuotas
      </p>
      <p>
        <span aria-hidden="true">🏠</span> Alquiler: el 1 de cada mes
      </p>
    </div>
  );
}

const STATEMENT = [
  { raw: "COMPRA TARJ 4821 SUPER SOL", icon: "🍔", category: "Comida", amount: "48,20 €" },
  { raw: "RECIBO ELECTRICIDAD 0093", icon: "🏠", category: "Hogar", amount: "61,75 €" },
  { raw: "PAGO 11/12 CINES CENTRO", icon: "🎬", category: "Ocio", amount: "17,00 €" },
  { raw: "METRO RECARGA 77120", icon: "🚌", category: "Transporte", amount: "20,00 €" },
];

/** Del texto del banco al gasto con su categoría. */
export function StatementArt() {
  return (
    <ul className="space-y-2.5">
      {STATEMENT.map((s) => (
        <li key={s.raw} className="grid items-center gap-1 sm:grid-cols-[1fr_2.25rem_1fr] sm:gap-2">
          <span className="truncate font-mono text-xs text-zinc-600 dark:text-zinc-400">
            {s.raw}
          </span>
          <svg
            viewBox="0 0 34 20"
            aria-hidden="true"
            className="hidden w-8 fill-none stroke-emerald-600 stroke-3 sm:block"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 10h26m-7-6 7 6-7 6" />
          </svg>
          <span className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-background px-3 py-2.5 font-medium dark:border-zinc-800">
            <span aria-hidden="true">{s.icon}</span>
            {s.category}
            <span className="ml-auto whitespace-nowrap tabular-nums">{s.amount}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const GOALS = [
  { name: "Vacaciones", percent: 75 },
  { name: "Fondo de emergencia", percent: 45 },
  { name: "Bicicleta", percent: 90 },
];

/** Metas de ahorro: un anillo por meta. */
export function GoalsArt() {
  return (
    <ul className="grid grid-cols-3 gap-3 sm:gap-5">
      {GOALS.map((g) => (
        <li key={g.name} className="text-center">
          <div className="relative">
            <svg viewBox="0 0 100 100" className="w-full -rotate-90 fill-none" aria-hidden="true">
              <circle cx="50" cy="50" r="42" strokeWidth="13" className="stroke-white/20" />
              <circle
                cx="50"
                cy="50"
                r="42"
                strokeWidth="13"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray={`${g.percent} 100`}
                className="stroke-emerald-300"
              />
            </svg>
            <p className="absolute inset-0 flex items-center justify-center text-xl font-semibold tracking-tight sm:text-3xl md:text-2xl lg:text-3xl">
              {g.percent}%
            </p>
          </div>
          <p className="mt-2 text-sm leading-tight sm:text-base">{g.name}</p>
        </li>
      ))}
    </ul>
  );
}

/** Pantalla de inicio de un teléfono con el ícono de la app entre otros. */
export function HomeScreenArt() {
  const app = <span className="aspect-square rounded-xl bg-white/30" />;
  return (
    <div
      aria-hidden="true"
      className="grid h-80 w-68 shrink-0 grid-cols-4 content-start gap-x-3.5 gap-y-4 rounded-t-[2.75rem] border-[9px] border-b-0 border-zinc-900 bg-linear-to-br from-emerald-200 via-sky-500 to-blue-900 px-5 pt-12 ring-1 ring-zinc-600"
    >
      {app}
      {app}
      {app}
      {app}
      {app}
      {app}
      <span className="col-span-2 row-span-2 text-center text-sm font-semibold text-white">
        <LogoMark className="mb-1 aspect-square w-full rounded-3xl text-5xl shadow-xl" />
        Gastos
      </span>
      {app}
      {app}
    </div>
  );
}
