"use client";

import { useCanInstall } from "@/lib/install";
import DemoActions from "./DemoActions";
import InstallLink from "./InstallLink";
import { HomeScreenArt } from "./LandingArt";

/** Cierre de la portada: instalar la app. Dentro de la app ya instalada (donde no hay nada que
 * instalar) quedan solo los botones de entrada. */
export default function LandingEnd() {
  const canInstall = useCanInstall();
  return (
    <section
      aria-labelledby="cierre"
      className="overflow-hidden bg-emerald-800 text-white dark:bg-emerald-900"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-x-10 px-5 pt-14 sm:px-6 md:flex-row md:items-end">
        <div className="w-full max-w-xl pb-12">
          <h2 id="cierre" className="text-4xl leading-none font-bold tracking-tight sm:text-5xl">
            {canInstall ? "Llévala en el teléfono" : "Empieza hoy"}
          </h2>
          {canInstall && (
            <p className="mt-4 text-lg text-emerald-100">
              Queda con su ícono, junto a tus otras apps. En Android, iPhone y computadora.
            </p>
          )}
          <div className="mt-7">
            <DemoActions
              variant={canInstall ? "secondary" : "hero"}
              signupLabel="Crear cuenta"
              loginLabel="Ya tengo cuenta"
              before={<InstallLink variant="solid" />}
            />
          </div>
        </div>
        {canInstall && <HomeScreenArt />}
      </div>
    </section>
  );
}
