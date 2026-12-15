"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { User, api, isUnauthorized } from "@/lib/api";
import { UserProvider } from "@/lib/user-context";
import { VIEWS } from "@/lib/views";
import { FeedbackProvider } from "./Feedback";
import { InfoIcon } from "./icons";
import { Loading, Skeleton } from "./Skeleton";
import ThemeToggle from "./ThemeToggle";
import UserMenu from "./UserMenu";

const NAV = [
  { href: "/dashboard", label: "Resumen" },
  { href: VIEWS.expenses.href, label: "Gastos" },
  { href: VIEWS.incomes.href, label: "Ingresos" },
  { href: "/accounts", label: "Cuentas" },
];

/**
 * Marco de las páginas con sesión: comprueba que hay sesión, dibuja la cabecera con la
 * navegación y el menú de la cuenta, y comparte el usuario con las páginas hijas.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // null mientras se comprueba la sesión
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch((err) => {
        if (isUnauthorized(err)) router.replace("/login");
        else setError("No se pudo conectar con el servidor. ¿Está el backend en marcha?");
      });
  }, [router]);

  async function logout() {
    await api.logout();
    router.replace("/");
  }

  if (error) return <p className="p-6 text-sm text-red-600">{error}</p>;
  if (!user) {
    // Mientras se comprueba la sesión: la cabecera vacía y un bloque donde irá la página
    return (
      <Loading>
        <div className="h-[6.375rem] border-b border-zinc-200 bg-background sm:h-[3.4375rem] dark:border-zinc-800" />
        <div className="mx-auto w-full max-w-6xl px-6 pt-6">
          <Skeleton className="h-48 rounded-xl" />
        </div>
      </Loading>
    );
  }

  return (
    <UserProvider value={{ user, setUser }}>
      {user.is_demo && (
        // Usuario temporal del modo demo (ver backend/app/demo.py): que quede claro que los
        // datos no son reales y cómo salir. Salir borra el usuario y sus datos. Va arriba de
        // la cabecera: debajo, la solapa de la página actual se abriría a la franja y no al contenido.
        <div className="border-b border-amber-200 bg-amber-50 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-2">
            <p className="flex items-center gap-2">
              <InfoIcon />
              {/* En el teléfono, versión corta: la larga ocupaba tres líneas */}
              <span className="sm:hidden">Demo · se borra en 24 h</span>
              <span className="hidden sm:inline">Estás en la demo: datos de ejemplo que se borran en 24 h.</span>
            </p>
            <button
              type="button"
              onClick={logout}
              className="shrink-0 font-medium underline underline-offset-2 hover:text-amber-700 dark:hover:text-amber-300"
            >
              <span className="sm:hidden">Salir</span>
              <span className="hidden sm:inline">Salir de la demo</span>
            </button>
          </div>
        </div>
      )}
      <header className="border-b border-zinc-200 bg-background dark:border-zinc-800">
        {/* Grid de 3 columnas (logo / nav / cuenta) en vez de `justify-between`, para que
            la navegación quede centrada de verdad — con `justify-between` el hijo del
            medio no cae en el centro real si el logo y los controles de la derecha no
            miden lo mismo. Las columnas de los costados son `1fr` (iguales entre sí) y la
            del medio es `auto` (del ancho del contenido), así el medio siempre queda
            centrado sin importar cuánto midan logo/cuenta. En pantallas angostas la
            navegación baja a su propia fila, también centrada, y la cuenta usa solo el ancho que
            necesita (`auto`) para dejarle al logo el resto sin que se parta en dos líneas. */}
        <div className="mx-auto grid w-full max-w-6xl grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 px-6 pt-3 sm:grid-cols-[1fr_auto_1fr]">
          {/* whitespace-nowrap: en un móvil de 390px el nombre se partía en dos líneas */}
          <Link href="/dashboard" className="flex items-center gap-2 whitespace-nowrap text-lg font-semibold">
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-lg bg-emerald-600 text-white"
            >
              $
            </span>
            Gestor de gastos
          </Link>

          {/* Solapa de carpeta: la página actual es una pestaña con borde, una línea verde
              arriba y el mismo gris (`bg-page`) que el fondo de la página, que tapa el borde
              inferior del encabezado justo debajo — así se ve "abierta" hacia el contenido.
              Para eso el contenedor no tiene relleno abajo (solo `pt-3`): la navegación llega
              hasta el borde y lo pisa con `-mb-px`. Cada solapa tiene 10px arriba (borde de 2 +
              `pt-2`) y 10px abajo (`pb-2.5`), así su texto queda a la altura del logo. Todas las solapas
              tienen el mismo borde (transparente en las inactivas) para no moverse al cambiar. */}
          <nav
            aria-label="Principal"
            className="col-span-2 row-start-2 -mb-px flex justify-center gap-1 self-stretch sm:col-span-1 sm:col-start-2 sm:row-start-1"
          >
            {NAV.map(({ href, label }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center rounded-t-lg border border-t-2 border-b-0 px-3 pt-2 pb-2.5 text-sm font-medium ${
                    active
                      ? "border-zinc-200 border-t-emerald-600 bg-page font-semibold text-emerald-700 dark:border-zinc-800 dark:border-t-emerald-500 dark:text-emerald-400"
                      : "border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center justify-end gap-1">
            <ThemeToggle />
            <UserMenu user={user} onLogout={logout} />
          </div>
        </div>
      </header>
      <FeedbackProvider>{children}</FeedbackProvider>
    </UserProvider>
  );
}
