"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api } from "@/lib/api";
import { usePublicConfig } from "@/lib/demo";
import { PlayIcon } from "./icons";

type Variant = "hero" | "secondary";

/** Botones de la portada: siempre van sobre verde oscuro. */
const button =
  "inline-flex items-center gap-2 rounded-lg border px-4 py-3 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-5";
export const landingButton = {
  solid: `${button} border-white bg-white text-emerald-800 hover:bg-emerald-50 disabled:opacity-70`,
  outline: `${button} border-white/50 hover:bg-white/10 disabled:opacity-70`,
};

/** Botón que crea un usuario demo y entra al panel. */
export function DemoButton({ className }: { className: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true);
    setError("");
    try {
      await api.startDemo();
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo conectar con el servidor");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={start} disabled={busy} className={className}>
        <PlayIcon />
        {busy ? "Preparando la demo…" : "Probar la demo"}
      </button>
      {error && (
        <p role="alert" className="basis-full text-sm font-medium text-rose-200">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * Botones principales de la portada. En modo demo (ver `lib/demo.ts`): "Probar la demo" y, si
 * el registro no está cerrado, crear cuenta (iniciar sesión queda arriba, en `LandingNav`).
 * Sin modo demo, los botones son crear cuenta e iniciar sesión.
 *
 * `variant="secondary"` los deja todos con borde, para cuando el que destaca es otro (el de
 * instalar, al final). `before`/`after`: ese otro botón, en la misma fila.
 */
export default function DemoActions({
  variant,
  signupLabel,
  loginLabel,
  before,
  after,
}: {
  variant: Variant;
  signupLabel: string;
  loginLabel: string;
  before?: React.ReactNode;
  after?: React.ReactNode;
}) {
  const config = usePublicConfig();
  const primary = variant === "hero" ? landingButton.solid : landingButton.outline;

  // Mientras se pregunta, los botones de la demo ocupan su lugar sin verse (`invisible` también
  // los saca del teclado): ni botones equivocados por un instante ni saltos al aparecer
  const { demo, registration } = config ?? { demo: true, registration: "open" };

  return (
    <div className={config ? "" : "invisible"}>
      <div className="flex flex-wrap gap-2.5">
        {before}
        {demo ? (
          <>
            <DemoButton className={primary} />
            {registration !== "closed" && (
              <Link href="/register" className={landingButton.outline}>
                {signupLabel}
              </Link>
            )}
          </>
        ) : (
          <>
            <Link href="/register" className={primary}>
              {signupLabel}
            </Link>
            <Link href="/login" className={landingButton.outline}>
              {loginLabel}
            </Link>
          </>
        )}
        {after}
      </div>
      {demo && variant === "hero" && (
        <p className="mt-3 max-w-sm text-sm text-emerald-100">
          La demo se abre sin registrarte, con 6 meses de datos de ejemplo que se borran en 24 h.
        </p>
      )}
    </div>
  );
}
