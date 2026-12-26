"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { ApiError, api, isUnauthorized } from "@/lib/api";
import { saveFile } from "@/lib/save-file";
import { card } from "@/lib/styles";
import Modal from "./Modal";
import PasswordInput from "./PasswordInput";

const outlineButton =
  "rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

/** Descargar todos los datos y eliminar la cuenta (en el perfil). Un usuario de la demo no
 * tiene contraseña conocida y se borra solo: no se le ofrece eliminar. */
export default function AccountDataSection({
  isDemo,
  onDeleted,
  onUnauthorized,
}: {
  isDemo: boolean;
  onDeleted: () => void;
  onUnauthorized: () => void;
}) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const close = useCallback(() => setConfirming(false), []);

  async function exportData() {
    setExporting(true);
    setError("");
    try {
      saveFile(await api.exportData());
    } catch (err) {
      if (isUnauthorized(err)) return onUnauthorized();
      setError(err instanceof ApiError ? err.message : "No se pudo descargar");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className={card}>
      <h2 className="mb-1 font-medium">Tus datos</h2>
      <p className="mb-4 text-sm text-zinc-500">
        Descarga un archivo JSON con todo lo que guardaste: cuentas, movimientos, presupuestos,
        recurrentes, cuotas y metas.{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          Cómo se tratan tus datos
        </Link>
      </p>
      <button type="button" onClick={exportData} disabled={exporting} className={outlineButton}>
        {exporting ? "Preparando…" : "Descargar mis datos"}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {!isDemo && (
        <div className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <h3 className="text-sm font-medium">Eliminar la cuenta</h3>
          <p className="mt-1 mb-4 text-sm text-zinc-500">
            Borra tu cuenta con todos sus datos. No se puede deshacer.
          </p>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
          >
            Eliminar mi cuenta
          </button>
        </div>
      )}

      {confirming && (
        <Modal title="Eliminar mi cuenta" onClose={close}>
          <DeleteForm onCancel={close} onDeleted={onDeleted} onUnauthorized={onUnauthorized} />
        </Modal>
      )}
    </section>
  );
}

function DeleteForm({
  onCancel,
  onDeleted,
  onUnauthorized,
}: {
  onCancel: () => void;
  onDeleted: () => void;
  onUnauthorized: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    setDeleting(true);
    setError("");
    try {
      await api.deleteAccount(password);
      onDeleted();
    } catch (err) {
      if (isUnauthorized(err)) return onUnauthorized();
      setError(err instanceof ApiError ? err.message : "No se pudo eliminar la cuenta");
      setDeleting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Se borran tus movimientos, cuentas, categorías, recurrentes, cuotas y metas. No hay forma
        de recuperarlos: si los quieres conservar, descárgalos antes.
      </p>
      <label className="block text-sm">
        Escribe tu contraseña para confirmar
        <PasswordInput
          name="password"
          required
          maxLength={128}
          autoComplete="current-password"
          className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} className={outlineButton}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={deleting}
          className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          {deleting ? "Eliminando…" : "Eliminar para siempre"}
        </button>
      </div>
    </form>
  );
}
