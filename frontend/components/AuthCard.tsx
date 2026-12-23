"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export const authInput =
  "w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";
export const authButton =
  "block w-full rounded-md bg-emerald-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50";
export const authLink = "text-emerald-700 hover:underline dark:text-emerald-400";

/** Marco de las pantallas de acceso que no son el login ni el registro (correo enviado,
 * confirmar el correo, recuperar la contraseña): logo, ícono, título y contenido. */
export default function AuthCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  // Al cambiar de paso el foco va al título, así un lector de pantalla anuncia la pantalla nueva
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [title]);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <Link href="/" className="text-2xl font-semibold hover:opacity-80">
        Gestor de gastos
      </Link>
      <div className="space-y-4 rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
        <span className="flex size-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          {icon}
        </span>
        <h1 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
          {title}
        </h1>
        {children}
      </div>
    </main>
  );
}
