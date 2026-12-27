import type { Metadata } from "next";
import Link from "next/link";
import DemoActions from "@/components/DemoActions";
import InstallLink, { InstallSection } from "@/components/InstallLink";
import LandingNav from "@/components/LandingNav";
import {
  CardIcon,
  ChartIcon,
  DollarIcon,
  FlagIcon,
  LockIcon,
  RepeatIcon,
  TargetIcon,
  TrendIcon,
  WalletIcon,
} from "@/components/icons";

export const metadata: Metadata = {
  title: "Gestor de gastos · Controla tus ingresos y gastos",
  description:
    "Anota tus ingresos y gastos, ponles un presupuesto y mira cada mes cuánto te queda. Con cuotas, gastos fijos, metas de ahorro y varias monedas.",
};

/** Para qué sirve: las preguntas que responde la app. */
const USES = [
  {
    Icon: ChartIcon,
    title: "Saber en qué gastas",
    text: "Cada gasto va a una categoría, y un gráfico te muestra cuánto se llevó cada una y si gastaste más o menos que el mes anterior.",
  },
  {
    Icon: TrendIcon,
    title: "Saber si llegas a fin de mes",
    text: "Ves cuánto entró, cuánto salió y cuánto te queda, con una estimación de cómo vas a terminar el mes según tu ritmo de gasto.",
  },
  {
    Icon: TargetIcon,
    title: "No pasarte del presupuesto",
    text: "Pon un tope mensual a Comida, Ocio o lo que quieras: la app te avisa al llegar al 80% y cuando lo alcanzas.",
  },
];

const FEATURES = [
  {
    Icon: RepeatIcon,
    title: "Gastos e ingresos fijos",
    text: "Alquiler, suscripciones o sueldo: los cargas una vez y se anotan solos. También ves los pagos de los próximos 30 días.",
  },
  {
    Icon: CardIcon,
    title: "Compras en cuotas",
    text: "Pon el total y la cantidad de cuotas: cada una aparece en su mes, y siempre sabes cuánto te falta pagar.",
  },
  {
    Icon: WalletIcon,
    title: "Todas tus cuentas",
    text: "Efectivo, banco, tarjeta y billeteras, cada una con su saldo. Pasar dinero de una a otra no cuenta como gasto.",
  },
  {
    Icon: DollarIcon,
    title: "Euros, dólares y pesos",
    text: "Cada cuenta puede tener su moneda. Los movimientos se convierten a la tuya con la cotización de su fecha.",
  },
  {
    Icon: FlagIcon,
    title: "Metas de ahorro",
    text: "Unas vacaciones, un fondo de emergencia: ves cuánto llevas y cuánto apartar por mes para llegar a tiempo.",
  },
  {
    Icon: LockIcon,
    title: "Tus datos son tuyos",
    text: "Nadie más ve tus movimientos desde su cuenta. Puedes pasarlos a Excel, descargar todo o eliminar tu cuenta cuando quieras.",
  },
];

const STEPS = [
  { title: "Crea tu cuenta", text: "Solo necesitas un email y una contraseña." },
  { title: "Registra tus movimientos", text: "Ingresos y gastos, con su categoría y su fecha." },
  { title: "Revisa tu balance", text: "El panel te muestra el resumen del mes y cómo evolucionas." },
];

function InfoCard({
  Icon,
  title,
  text,
}: {
  Icon: () => React.JSX.Element;
  title: string;
  text: string;
}) {
  return (
    <li className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
        <Icon />
      </span>
      <h3 className="font-medium">{title}</h3>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{text}</p>
    </li>
  );
}

/** Vista previa ilustrativa del panel (datos de ejemplo, no reales). */
function PreviewCard() {
  const months = [
    { label: "may", income: 55, expense: 38 },
    { label: "jun", income: 60, expense: 44 },
    { label: "jul", income: 58, expense: 62 },
    { label: "ago", income: 72, expense: 40 },
    { label: "sep", income: 80, expense: 46 },
  ];
  return (
    <div
      aria-hidden="true"
      className="w-full max-w-md rounded-2xl border border-zinc-200 bg-background p-5 shadow-lg dark:border-zinc-800"
    >
      <p className="text-sm text-zinc-500">Balance del mes</p>
      <p className="mb-4 text-3xl font-semibold tabular-nums text-emerald-600">1250,00 US$</p>
      <div className="mb-5 grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-zinc-500">Ingresos</p>
          <p className="font-medium tabular-nums">2400,00 US$</p>
        </div>
        <div>
          <p className="text-zinc-500">Gastos</p>
          <p className="font-medium tabular-nums">1150,00 US$</p>
        </div>
      </div>
      <ul className="flex h-28 items-end justify-between gap-3">
        {months.map((m) => (
          <li key={m.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="flex h-full w-full items-end justify-center gap-1">
              <span className="w-3 rounded-t bg-emerald-500" style={{ height: `${m.income}%` }} />
              <span className="w-3 rounded-t bg-rose-500" style={{ height: `${m.expense}%` }} />
            </span>
            <span className="text-xs text-zinc-500">{m.label}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-center text-xs text-zinc-400">Ejemplo ilustrativo</p>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-5xl items-center gap-12 px-6 pt-8 pb-16 md:grid-cols-2 md:pt-16">
          <div>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
              Ten claro en qué se va <span className="text-emerald-600">tu dinero</span>
            </h1>
            <p className="mt-5 text-lg text-zinc-600 dark:text-zinc-400">
              Anota lo que gastas y lo que ganas, y mira en el momento cuánto te queda este mes, qué
              pagos se vienen y cómo vas con tus presupuestos.
            </p>
            <div className="mt-8">
              <DemoActions variant="hero" signupLabel="Crear cuenta" loginLabel="Iniciar sesión" />
            </div>
            <div className="mt-4">
              <InstallLink />
            </div>
          </div>
          <div className="flex justify-center md:justify-end">
            <PreviewCard />
          </div>
        </section>

        <section aria-labelledby="para-que" className="mx-auto w-full max-w-5xl px-6 pb-16">
          <h2 id="para-que" className="text-2xl font-semibold">
            Para qué te sirve
          </h2>
          <ul className="mt-8 grid gap-6 md:grid-cols-3">
            {USES.map((item) => (
              <InfoCard key={item.title} {...item} />
            ))}
          </ul>
        </section>

        <section aria-labelledby="funciones" className="border-y border-zinc-200 dark:border-zinc-800">
          <div className="mx-auto w-full max-w-5xl px-6 py-16">
            <h2 id="funciones" className="text-2xl font-semibold">
              Qué puedes llevar en la app
            </h2>
            <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((item) => (
                <InfoCard key={item.title} {...item} />
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="como-funciona" className="mx-auto w-full max-w-5xl px-6 py-16">
          <h2 id="como-funciona" className="text-2xl font-semibold">
            Empieza en tres pasos
          </h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-semibold text-white"
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-medium">{s.title}</h3>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <InstallSection />

        <section className="mx-auto w-full max-w-5xl px-6 pb-20">
          <div className="rounded-2xl bg-emerald-600 px-6 py-12 text-center text-white">
            <h2 className="text-2xl font-semibold">¿Listo para ordenar tus finanzas?</h2>
            <div className="mt-6">
              <DemoActions variant="banner" signupLabel="Crear cuenta" loginLabel="Ya tengo cuenta" />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 px-6 py-6 text-center text-sm text-zinc-500 dark:border-zinc-800">
        <p className="mb-2">
          Es gratis, pero puede dejar de estar disponible y no hay copias de seguridad: descarga tus
          datos desde tu perfil cada tanto.
        </p>
        Gestor de gastos ·{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          Privacidad
        </Link>
      </footer>
    </div>
  );
}
