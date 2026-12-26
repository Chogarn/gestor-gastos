"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api } from "@/lib/api";
import { linkToken } from "@/lib/link-token";
import AuthCard, { authButton, authInput, authLink } from "./AuthCard";
import { CheckIcon, LockIcon } from "./icons";
import PasswordInput from "./PasswordInput";

export default function ResetPassword() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get("password"));
    if (password !== String(data.get("confirm"))) {
      setError("Las contraseñas no coinciden");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api.resetPassword(linkToken(), password);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo conectar con el servidor");
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    return (
      <AuthCard icon={<CheckIcon />} title="Contraseña cambiada">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Cerramos tus sesiones abiertas. Entra con la contraseña nueva.
        </p>
        <Link href="/login" className={authButton}>
          Iniciar sesión
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={<LockIcon />} title="Crea una contraseña nueva">
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block text-sm">
          Contraseña nueva
          <PasswordInput
            name="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            className={authInput}
          />
          <span className="mt-1 block text-xs text-zinc-500">Mínimo 8 caracteres.</span>
        </label>
        <label className="block text-sm">
          Repite la contraseña
          <PasswordInput
            name="confirm"
            required
            maxLength={128}
            autoComplete="new-password"
            className={authInput}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button type="submit" disabled={saving} className={authButton}>
          {saving ? "Guardando…" : "Cambiar contraseña"}
        </button>
      </form>
      <p className="text-center text-sm">
        <Link href="/forgot-password" className={authLink}>
          Pedir otro enlace
        </Link>
      </p>
    </AuthCard>
  );
}
