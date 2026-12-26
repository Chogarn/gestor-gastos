"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { REPO_URL, usePublicConfig } from "@/lib/demo";

const buttonBase = "whitespace-nowrap rounded-md px-2.5 py-2 text-sm font-medium sm:px-4";

/** Barra superior de la página de inicio: adapta los botones según haya sesión o no. */
export default function LandingNav() {
  // undefined mientras se comprueba, para no mostrar botones equivocados por un instante
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>(undefined);
  const config = usePublicConfig();
  // Solo demo: sin cuentas que crear ni con las que entrar
  const demoOnly = config?.demo && config.registration === "closed";

  useEffect(() => {
    api
      .me()
      .then(() => setLoggedIn(true))
      .catch(() => setLoggedIn(false));
  }, []);

  return (
    <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 p-6">
      <Link href="/" className="flex items-center gap-2 text-lg font-semibold">
        <span
          aria-hidden="true"
          className="flex size-8 items-center justify-center rounded-lg bg-emerald-600 text-white"
        >
          $
        </span>
        Gestor de gastos
      </Link>

      <nav aria-label="Acceso" className="ml-auto flex min-h-10 shrink-0 items-center gap-1 sm:gap-2">
        {loggedIn === true && (
          <Link
            href="/dashboard"
            className={`${buttonBase} bg-emerald-600 text-white hover:bg-emerald-700`}
          >
            Ir a mi panel
          </Link>
        )}
        {loggedIn === false && demoOnly && (
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonBase} hover:bg-zinc-100 dark:hover:bg-zinc-900`}
          >
            Ver el código
          </a>
        )}
        {loggedIn === false && config && !demoOnly && (
          <>
            <Link
              href="/login"
              className={`${buttonBase} hover:bg-zinc-100 dark:hover:bg-zinc-900`}
            >
              Iniciar sesión
            </Link>
            <Link
              href="/register"
              className={`${buttonBase} ${
                // Con demo, el botón que tiene que destacar es "Probar la demo"
                config.demo
                  ? "border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  : "bg-emerald-600 text-white hover:bg-emerald-700"
              }`}
            >
              Crear cuenta
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
