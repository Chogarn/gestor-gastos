"use client";

import { useState } from "react";
import { Account, AccountKind, ApiError, api, isUnauthorized } from "@/lib/api";
import { ACCOUNT_KINDS, ACCOUNT_KIND_LABELS } from "@/lib/accounts";
import { accountCurrencies, currencyLabel } from "@/lib/currencies";
import { useUser } from "@/lib/user-context";
import Modal from "./Modal";

type Props = {
  /** La cuenta a editar, o `null` para crear una */
  editing: Account | null;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
};

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

/** Alta o edición de una cuenta: nombre, tipo, moneda y saldo inicial. La moneda solo se
 * puede cambiar mientras la cuenta no tenga nada cargado (si no, el backend da 409). */
export default function AccountModal({ editing, onClose, onSaved, onUnauthorized }: Props) {
  const { user } = useUser();
  const currencies = accountCurrencies(user.currency);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const input = {
      name: String(data.get("name")),
      kind: String(data.get("kind")) as AccountKind,
      currency: String(data.get("currency")),
      initial_balance: String(data.get("initial_balance") || "0"),
    };
    setSaving(true);
    setError("");
    try {
      if (editing) await api.accounts.update(editing.id, input);
      else await api.accounts.create(input);
    } catch (err) {
      setSaving(false);
      if (isUnauthorized(err)) onUnauthorized();
      else setError(err instanceof ApiError ? err.message : "No se pudo guardar");
      return;
    }
    onSaved();
    onClose();
  }

  return (
    <Modal title={editing ? "Editar cuenta" : "Nueva cuenta"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="grid gap-3">
        <input
          name="name"
          placeholder="Nombre (ej. Banco, Efectivo, Visa)"
          aria-label="Nombre"
          required
          maxLength={50}
          defaultValue={editing?.name}
          className={inputClass}
        />
        <select
          name="kind"
          aria-label="Tipo de cuenta"
          defaultValue={editing?.kind ?? "bank"}
          className={inputClass}
        >
          {ACCOUNT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {ACCOUNT_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
        <label className="grid gap-1 text-sm">
          Moneda
          <select
            name="currency"
            defaultValue={editing?.currency ?? user.currency}
            className={inputClass}
          >
            {currencies.map((code) => (
              <option key={code} value={code}>
                {currencyLabel(code)} ({code}){code === user.currency ? " · principal" : ""}
              </option>
            ))}
          </select>
          <span className="text-xs text-zinc-500">
            Los movimientos de esta cuenta van en esta moneda. Los de una moneda distinta de la
            principal se convierten con la cotización de su día para los totales.
          </span>
        </label>
        <label className="grid gap-1 text-sm">
          Saldo inicial
          <input
            name="initial_balance"
            type="number"
            inputMode="decimal"
            step="0.01"
            defaultValue={editing?.initial_balance ?? "0"}
            className={inputClass}
          />
          <span className="text-xs text-zinc-500">
            Lo que había en la cuenta antes del primer movimiento que cargaste. En una tarjeta
            con deuda, ponlo en negativo.
          </span>
        </label>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {editing ? "Guardar cambios" : "Crear cuenta"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
