"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { STUDY_NOTICE } from "@/lib/copy";
import { usePublicConfig } from "@/lib/demo";
import { authButton, authInput as inputClass, authLink } from "./AuthCard";
import CheckEmail from "./CheckEmail";
import PasswordInput from "./PasswordInput";

type Props = { mode: "login" | "register" };

const COPY = {
  login: {
    title: "Iniciar sesión",
    submit: "Entrar",
    switchText: "¿No tienes cuenta?",
    switchLink: "Regístrate",
    switchHref: "/register",
  },
  register: {
    title: "Crear cuenta",
    submit: "Crear cuenta",
    switchText: "¿Ya tienes cuenta?",
    switchLink: "Inicia sesión",
    switchHref: "/login",
  },
} as const;

export default function AuthForm({ mode }: Props) {
  const router = useRouter();
  const copy = COPY[mode];
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Email al que le falta confirmar el correo: muestra "Revisa tu correo" en vez del formulario
  const [pendingEmail, setPendingEmail] = useState("");
  const config = usePublicConfig();
  const registration = config?.registration;

  // Si ya hay una sesión válida, ir directamente al panel
  useEffect(() => {
    api
      .me()
      .then(() => router.replace("/dashboard"))
      .catch(() => {});
  }, [router]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));

    if (mode === "register" && password !== String(data.get("confirm"))) {
      setError("Las contraseñas no coinciden");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const result = await (mode === "login"
        ? api.login(email, password)
        : api.register(email, password, String(data.get("referencia") ?? "")));
      if ("verification_pending" in result) {
        setPendingEmail(email);
        setSaving(false);
        return;
      }
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof ApiError && err.fields.unverified) {
        // Contraseña correcta pero correo sin confirmar: el enlace viejo pudo vencer, va otro
        await api.resendVerification(email).catch(() => {});
        setPendingEmail(email);
        setSaving(false);
        return;
      }
      setError(err instanceof ApiError ? err.message : "No se pudo conectar con el servidor");
      setSaving(false);
    }
  }

  if (pendingEmail) {
    return (
      <CheckEmail email={pendingEmail} purpose="verify" onBack={() => setPendingEmail("")} />
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <Link href="/" className="text-2xl font-semibold hover:opacity-80">
          Gestor de gastos
        </Link>
        <p className="text-sm text-zinc-500">{copy.title}</p>
        {mode === "register" && config?.demo && registration !== "closed" && (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{STUDY_NOTICE}</p>
        )}
        {mode === "register" && registration === "invite" && (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            Por ahora solo con invitación: usa el correo al que te invitaron.
          </p>
        )}
        {mode === "register" && registration === "closed" && (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            El registro está cerrado por ahora.
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800"
      >
        <label className="block text-sm">
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            maxLength={254}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="block text-sm">
          Contraseña
          <PasswordInput
            name="password"
            required
            minLength={mode === "register" ? 8 : undefined}
            maxLength={128}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className={inputClass}
          />
          {mode === "register" && (
            <span className="mt-1 block text-xs text-zinc-500">Mínimo 8 caracteres.</span>
          )}
        </label>
        {mode === "register" && (
          <label className="block text-sm">
            Repite la contraseña
            <PasswordInput
              name="confirm"
              required
              maxLength={128}
              autoComplete="new-password"
              className={inputClass}
            />
          </label>
        )}

        {mode === "register" && (
          // Trampa para programas que completan todo: nadie la ve ni llega con el teclado
          <div aria-hidden="true" className="absolute -left-[9999px]">
            <input name="referencia" type="text" tabIndex={-1} autoComplete="off" />
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className={authButton}
        >
          {copy.submit}
        </button>
        {mode === "register" && (
          <p className="text-center text-xs text-zinc-500">
            <Link href="/privacy" className="underline underline-offset-2">
              Cómo se tratan tus datos
            </Link>
          </p>
        )}
        {mode === "login" && (
          <p className="text-center text-sm">
            <Link href="/forgot-password" className={authLink}>
              ¿Olvidaste tu contraseña?
            </Link>
          </p>
        )}
      </form>

      <p className="text-center text-sm text-zinc-500">
        {copy.switchText}{" "}
        <Link href={copy.switchHref} className={authLink}>
          {copy.switchLink}
        </Link>
      </p>
    </main>
  );
}
