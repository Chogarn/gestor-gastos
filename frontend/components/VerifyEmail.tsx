"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api } from "@/lib/api";
import { linkToken } from "@/lib/link-token";
import AuthCard, { authButton, authLink } from "./AuthCard";
import { CheckIcon, MailIcon } from "./icons";

/** Confirma el correo con un botón, no al cargar la página: algunos servicios de correo abren
 * los enlaces solos para revisarlos y confirmarían cuentas que nadie pidió. */
export default function VerifyEmail() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function confirm() {
    setSaving(true);
    setError("");
    try {
      await api.verifyEmail(linkToken());
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo conectar con el servidor");
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    return (
      <AuthCard icon={<CheckIcon />} title="Correo confirmado">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Tu cuenta está lista. Entra con tu email y tu contraseña.
        </p>
        <Link href="/login" className={authButton}>
          Iniciar sesión
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={<MailIcon />} title="Confirma tu correo">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Es el último paso para activar tu cuenta. Si no la creaste tú, cierra esta página.
      </p>
      <button type="button" onClick={confirm} disabled={saving} className={authButton}>
        {saving ? "Confirmando…" : "Confirmar mi correo"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}.{" "}
          <Link href="/login" className="underline">
            Inicia sesión para pedir otro
          </Link>
        </p>
      )}
      <p className="text-center text-sm">
        <Link href="/" className={authLink}>
          Ir al inicio
        </Link>
      </p>
    </AuthCard>
  );
}
