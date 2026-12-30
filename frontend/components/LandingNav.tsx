"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { usePublicConfig } from "@/lib/demo";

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
    <header className="relative -mb-px bg-emerald-800 text-white dark:bg-emerald-900">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-lg bg-emerald-600 text-white"
          >
            $
          </span>
          {/* En el celular no entra junto a los botones: queda el ícono */}
          <span className="sr-only sm:not-sr-only">Gestor de gastos</span>
        </Link>

        <nav
          aria-label="Acceso"
          className="ml-auto flex min-h-10 shrink-0 items-center gap-1 sm:gap-2"
        >
          {loggedIn === true && (
            <Link
              href="/dashboard"
              className={`${buttonBase} bg-white text-emerald-800 hover:bg-emerald-50`}
            >
              Ir a mi panel
            </Link>
          )}
          {loggedIn === false && config && !demoOnly && (
            <>
              <Link href="/login" className={`${buttonBase} hover:bg-white/10`}>
                Iniciar sesión
              </Link>
              <Link
                href="/register"
                className={`${buttonBase} ${
                  // Con demo, el botón que tiene que destacar es "Probar la demo"
                  config.demo
                    ? "border border-white/50 hover:bg-white/10"
                    : "bg-white text-emerald-800 hover:bg-emerald-50"
                }`}
              >
                Crear cuenta
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
