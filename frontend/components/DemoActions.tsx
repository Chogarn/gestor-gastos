"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api } from "@/lib/api";
import { REPO_URL, useDemoMode } from "@/lib/demo";
import { CodeIcon, PlayIcon } from "./icons";

type Variant = "hero" | "banner";

// Mismos botones que tenía la portada; en el bloque verde del final van invertidos
const styles: Record<Variant, { primary: string; secondary: string; note: string; row: string }> = {
  hero: {
    primary:
      "inline-flex items-center gap-2 rounded-md bg-emerald-600 px-6 py-3 text-base font-medium text-white hover:bg-emerald-700 disabled:opacity-70",
    secondary:
      "inline-flex items-center gap-2 rounded-md border border-zinc-300 px-6 py-3 text-base font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900",
    note: "text-sm text-zinc-500",
    row: "",
  },
  banner: {
    primary:
      "inline-flex items-center gap-2 rounded-md bg-white px-6 py-3 text-base font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-70",
    secondary:
      "inline-flex items-center gap-2 rounded-md border border-white/60 px-6 py-3 text-base font-medium hover:bg-emerald-700",
    note: "text-sm text-emerald-50",
    row: "justify-center",
  },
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
        <p role="alert" className="basis-full text-sm text-red-600">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * Botones principales de la portada. En modo demo (ver `lib/demo.ts`): "Probar la demo" y
 * "Ver el código", porque la demo está para mostrar el proyecto; si además el registro está
 * abierto, crear cuenta e iniciar sesión quedan en la barra de arriba (`LandingNav`).
 * Sin modo demo, los botones son crear cuenta e iniciar sesión.
 */
export default function DemoActions({
  variant,
  signupLabel,
  loginLabel,
}: {
  variant: Variant;
  signupLabel: string;
  loginLabel: string;
}) {
  const demo = useDemoMode();
  const s = styles[variant];

  // Mientras se pregunta, un hueco del mismo alto: sin botones equivocados por un instante
  if (demo === undefined) return <div aria-hidden="true" className="h-12" />;

  if (!demo) {
    return (
      <div className={`flex flex-wrap gap-3 ${s.row}`}>
        <Link href="/register" className={s.primary}>
          {signupLabel}
        </Link>
        <Link href="/login" className={s.secondary}>
          {loginLabel}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={`flex flex-wrap gap-3 ${s.row}`}>
        <DemoButton className={s.primary} />
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={s.secondary}>
          <CodeIcon />
          Ver el código
        </a>
      </div>
      <p className={s.note}>
        Entras sin registrarte, con 6 meses de datos de ejemplo que se borran en 24 h.
      </p>
    </div>
  );
}
