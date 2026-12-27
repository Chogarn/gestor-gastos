"use client";

import { useCallback, useRef, useState } from "react";
import { promptInstall, useCanInstall } from "@/lib/install";
import { InstallIcon } from "./icons";
import InstallHelp from "./InstallHelp";

/** Botón "Instalar app" de la portada; no aparece dentro de la app ya instalada. */
export default function InstallLink() {
  const canInstall = useCanInstall();
  const [help, setHelp] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const closeHelp = useCallback(() => {
    setHelp(false);
    buttonRef.current?.focus();
  }, []);

  if (!canInstall) return null;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={async () => setHelp(!(await promptInstall()))}
        className="inline-flex items-center gap-2 rounded-md border border-emerald-600 bg-emerald-50 px-6 py-3 text-base font-medium text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900"
      >
        <InstallIcon />
        Instalar app
      </button>
      {help && <InstallHelp onClose={closeHelp} />}
    </>
  );
}

/** Bloque de la portada que explica qué se gana instalándola. */
export function InstallSection() {
  if (!useCanInstall()) return null;
  return (
    <section aria-labelledby="instalar" className="mx-auto w-full max-w-5xl px-6 pb-16">
      <div className="flex flex-col items-start gap-6 rounded-xl border border-zinc-200 p-6 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
        <div className="max-w-xl">
          <h2 id="instalar" className="text-2xl font-semibold">
            Llévala en el teléfono
          </h2>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            Instálala y queda con su ícono junto a tus otras aplicaciones, para anotar un gasto en
            el momento. Funciona en Android, iPhone y computadora, sin pasar por una tienda de
            aplicaciones. Necesita conexión a internet.
          </p>
        </div>
        <div className="shrink-0">
          <InstallLink />
        </div>
      </div>
    </section>
  );
}
