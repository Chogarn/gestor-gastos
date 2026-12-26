"use client";

import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";
import AuthCard, { authButton, authLink } from "./AuthCard";
import { MailIcon } from "./icons";

const WAIT_SECONDS = 30;

/** "Revisa tu correo", tras registrarse o pedir una contraseña nueva. El texto no afirma que
 * el correo salió: decirlo revelaría qué emails tienen cuenta o están invitados. */
export default function CheckEmail({
  email,
  purpose,
  onBack,
}: {
  email: string;
  purpose: "verify" | "reset";
  onBack: () => void;
}) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(WAIT_SECONDS);

  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function resend() {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await (purpose === "verify" ? api.resendVerification(email) : api.forgotPassword(email));
      setNotice("Listo. Si no lo ves en unos minutos, mira en correo no deseado.");
      setWait(WAIT_SECONDS);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo conectar con el servidor");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard icon={<MailIcon />} title="Revisa tu correo">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {purpose === "verify" ? (
          <>
            Si <strong className="break-words">{email}</strong> puede registrarse, te llegará un
            enlace para activar tu cuenta. Vence en 24 horas.
          </>
        ) : (
          <>
            Si <strong className="break-words">{email}</strong> tiene una cuenta, te llegará un
            enlace para crear una contraseña nueva. Vence en 30 minutos.
          </>
        )}
      </p>
      <button type="button" onClick={resend} disabled={busy || wait > 0} className={authButton}>
        {wait > 0 ? `Reenviar correo (${wait} s)` : "Reenviar correo"}
      </button>
      <p role="status" className="text-sm text-zinc-600 empty:hidden dark:text-zinc-400">
        {notice}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <p className="text-center text-sm">
        <button type="button" onClick={onBack} className={authLink}>
          Usar otro correo
        </button>
      </p>
    </AuthCard>
  );
}
