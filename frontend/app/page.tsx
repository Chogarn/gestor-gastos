import type { Metadata } from "next";
import Link from "next/link";
import DemoActions from "@/components/DemoActions";
import InstallLink from "@/components/InstallLink";
import {
  BudgetArt,
  CategoriesArt,
  GoalsArt,
  InstallmentsArt,
  PhoneArt,
  StatementArt,
} from "@/components/LandingArt";
import LandingEnd from "@/components/LandingEnd";
import LandingNav from "@/components/LandingNav";

export const metadata: Metadata = {
  title: "Gestor de gastos · Controla tus ingresos y gastos",
  description:
    "Anota tus ingresos y gastos o sube el resumen del banco, ponles un presupuesto y mira cada mes cuánto te queda. Con cuotas, gastos fijos, metas de ahorro y varias monedas.",
};

/** Recuadro del mosaico: un título y un dibujo, casi sin texto. `className` da color y ancho. */
function Tile({
  title,
  text,
  className,
  children,
}: {
  title: string;
  text?: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`flex flex-col justify-between gap-7 rounded-3xl p-5 sm:p-7 md:min-h-90 ${className}`}
    >
      <div>
        <h2 className="text-2xl leading-tight font-bold tracking-tight text-balance lg:text-3xl">
          {title}
        </h2>
        {text && <p className="mt-2">{text}</p>}
      </div>
      {children}
    </section>
  );
}

const neutral = "bg-zinc-100 dark:bg-zinc-900";

export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />

      <main className="flex-1">
        <section className="overflow-hidden bg-emerald-800 text-white dark:bg-emerald-900">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-x-5 gap-y-8 px-5 pt-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <h1 className="text-5xl leading-none font-bold tracking-tighter text-balance lg:text-7xl">
                Tu dinero, en una sola pantalla
              </h1>
              <div className="mt-7">
                <DemoActions
                  variant="hero"
                  signupLabel="Crear cuenta"
                  loginLabel="Iniciar sesión"
                  after={<InstallLink variant="outline" />}
                />
              </div>
            </div>
            <PhoneArt />
          </div>
        </section>

        <div className="mx-auto grid w-full max-w-7xl gap-3 p-3 md:grid-cols-6">
          <Tile title="En qué se va" className={`md:col-span-4 ${neutral}`}>
            <CategoriesArt />
          </Tile>
          <Tile
            title="Te avisa antes de pasarte"
            className="bg-amber-200 text-amber-950 md:col-span-2"
          >
            <BudgetArt />
          </Tile>
          <Tile
            title="Cuotas y gastos fijos se anotan solos"
            className="bg-rose-200 text-rose-950 md:col-span-2"
          >
            <InstallmentsArt />
          </Tile>
          <Tile
            title="Sube el resumen del banco"
            text="En CSV o Excel. Te propone una categoría para cada movimiento."
            className={`md:col-span-4 ${neutral}`}
          >
            <StatementArt />
          </Tile>
          <Tile title="Metas de ahorro" className="bg-emerald-800 text-white md:col-span-3">
            <GoalsArt />
          </Tile>
          <Tile
            title="Euros, dólares y pesos juntos"
            className="bg-blue-700 text-white md:col-span-3"
          >
            <p className="text-4xl leading-tight font-bold tracking-tight tabular-nums lg:text-5xl lg:leading-tight">
              1.200 €<span className="block text-blue-100">540 US$</span>
              <span className="block text-blue-200">310.000 ARS</span>
            </p>
          </Tile>
        </div>

        <LandingEnd />
      </main>

      <footer className="px-6 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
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
