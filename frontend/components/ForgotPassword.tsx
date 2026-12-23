"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api } from "@/lib/api";
import AuthCard, { authButton, authInput, authLink } from "./AuthCard";
import CheckEmail from "./CheckEmail";
import { LockIcon } from "./icons";

export default function ForgotPassword() {
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setSaving(true);
    setError("");
    try {
      await api.forgotPassword(email);
      setSentTo(email);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo conectar con el servidor");
    } finally {
      setSaving(false);
    }
  }

  if (sentTo) return <CheckEmail email={sentTo} purpose="reset" onBack={() => setSentTo("")} />;

  return (
    <AuthCard icon={<LockIcon />} title="¿Olvidaste tu contraseña?">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Te mandamos un enlace para crear una nueva.
      </p>
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block text-sm">
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            maxLength={254}
            className={`${authInput} mt-1`}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button type="submit" disabled={saving} className={authButton}>
          {saving ? "Enviando…" : "Enviar enlace"}
        </button>
      </form>
      <p className="text-center text-sm">
        <Link href="/login" className={authLink}>
          Volver a iniciar sesión
        </Link>
      </p>
    </AuthCard>
  );
}
