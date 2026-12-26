import type { Metadata } from "next";
import Link from "next/link";
import DemoActions from "@/components/DemoActions";
import InstallLink from "@/components/InstallLink";
import LandingNav from "@/components/LandingNav";
import { STUDY_NOTICE } from "@/lib/copy";
import { REPO_URL } from "@/lib/demo";

export const metadata: Metadata = {
  title: "Gestor de gastos · Controla tus ingresos y gastos",
  description:
    "Registra tus ingresos y gastos, organízalos por categorías y mira cada mes cuánto te queda.",
};

const FEATURES = [
  {
    title: "Ingresos y gastos en un solo lugar",
    text: "Anota cada movimiento en segundos y edítalo o bórralo cuando quieras. Sin hojas de cálculo.",
  },
  {
    title: "Categorías a tu medida",
    text: "Empiezas con categorías listas (Comida, Transporte, Salario…) y creas las tuyas, por separado para gastos e ingresos.",
  },
  {
    title: "Balance y evolución mensual",
    text: "Mira cuánto entra, cuánto sale y cuánto te queda cada mes, y compara los últimos 6 o 12 meses de un vistazo.",
  },
  {
    title: "Tus datos son solo tuyos",
    text: "Cada cuenta ve únicamente su información. Las contraseñas se guardan cifradas con hash, nunca en texto plano.",
  },
];

/** Criterios con los que está hecha: lo que mira quien evalúa el proyecto. */
const CRITERIA = [
  {
    title: "Seguridad desde el diseño",
    text: "Cerrar sesión o cambiar la contraseña invalida la cookie en todos los dispositivos, y nadie puede averiguar qué correos tienen cuenta.",
  },
  {
    title: "Solo las piezas necesarias",
    text: "Los límites de intentos se cuentan en PostgreSQL y los recurrentes se generan al entrar: sin otro servicio que pagar, vigilar o que pueda fallar.",
  },
  {
    title: "Probada, también contra abusos",
    text: "Más de 400 pruebas automáticas, con casos como intentos de acceso en masa, topes de datos y accesos a cuentas ajenas.",
  },
];

const STEPS = [
  { title: "Crea tu cuenta", text: "Solo necesitas un email y una contraseña." },
  { title: "Registra tus movimientos", text: "Ingresos y gastos, con su categoría y su fecha." },
  { title: "Revisa tu balance", text: "El panel te muestra el resumen del mes y cómo evolucionas." },
];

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
            <p className="mb-4 inline-block rounded-full bg-emerald-100 px-3 py-1 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              Proyecto personal de estudio
            </p>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
              Ten claro en qué se va <span className="text-emerald-600">tu dinero</span>
            </h1>
            <p className="mt-5 text-lg text-zinc-600 dark:text-zinc-400">
              Registra tus ingresos y gastos, organízalos por categorías y descubre cada mes cuánto te
              queda. Hecha con Next.js, Flask y PostgreSQL.
            </p>
            <div className="mt-8">
              <DemoActions variant="hero" signupLabel="Crear cuenta" loginLabel="Iniciar sesión" />
            </div>
            <InstallLink />
            <p className="mt-3 text-sm text-zinc-500">{STUDY_NOTICE}</p>
          </div>
          <div className="flex justify-center md:justify-end">
            <PreviewCard />
          </div>
        </section>

        <section aria-labelledby="criterios" className="mx-auto w-full max-w-5xl px-6 pb-16">
          <h2 id="criterios" className="text-2xl font-semibold">
            Cómo está pensada
          </h2>
          <ul className="mt-8 grid gap-6 md:grid-cols-3">
            {CRITERIA.map((c) => (
              <li key={c.title} className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
                <h3 className="font-medium">{c.title}</h3>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{c.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm">
            <a
              href={`${REPO_URL}#criterios-y-decisiones`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Leer las decisiones técnicas en GitHub →
            </a>
          </p>
        </section>

        <section aria-labelledby="funciones" className="border-y border-zinc-200 dark:border-zinc-800">
          <div className="mx-auto w-full max-w-5xl px-6 py-16">
            <h2 id="funciones" className="text-2xl font-semibold">
              Todo lo que necesitas para llevar tus cuentas
            </h2>
            <ul className="mt-8 grid gap-6 sm:grid-cols-2">
              {FEATURES.map((f) => (
                <li key={f.title} className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
                  <h3 className="font-medium">{f.title}</h3>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{f.text}</p>
                </li>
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

        <section className="mx-auto w-full max-w-5xl px-6 pb-20">
          <div className="rounded-2xl bg-emerald-600 px-6 py-12 text-center text-white">
            <h2 className="text-2xl font-semibold">¿Listo para ordenar tus finanzas?</h2>
            <div className="mt-6">
              <DemoActions variant="banner" signupLabel="Crear cuenta" loginLabel="Ya tengo cuenta" />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 py-6 text-center text-sm text-zinc-500 dark:border-zinc-800">
        Gestor de gastos ·{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          Privacidad
        </Link>
      </footer>
    </div>
  );
}
