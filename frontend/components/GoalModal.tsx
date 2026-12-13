"use client";

import { useState } from "react";
import { Account, ApiError, SavingsGoal, api, isUnauthorized } from "@/lib/api";
import Modal from "./Modal";

type Props = {
  /** La meta a editar, o `null` para crear una */
  editing: SavingsGoal | null;
  accounts: Account[];
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
};

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

/** Alta o edición de una meta: nombre, objetivo, fecha opcional y de dónde sale lo ahorrado
 * (aportes que se cargan a mano, o el saldo de una cuenta). */
export default function GoalModal({ editing, accounts, onClose, onSaved, onUnauthorized }: Props) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const accountId = Number(data.get("account_id"));
    const input = {
      name: String(data.get("name")),
      target_amount: String(data.get("target_amount")),
      target_date: String(data.get("target_date") || "") || null,
      account_id: accountId || null,
    };
    setSaving(true);
    setError("");
    try {
      if (editing) await api.goals.update(editing.id, input);
      else await api.goals.create(input);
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
    <Modal title={editing ? "Editar meta" : "Nueva meta de ahorro"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="grid gap-3">
        <input
          name="name"
          placeholder="Nombre (ej. Vacaciones, Fondo de emergencia)"
          aria-label="Nombre"
          required
          maxLength={100}
          defaultValue={editing?.name}
          className={inputClass}
        />
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-500">Quiero juntar</span>
          <input
            name="target_amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            required
            defaultValue={editing?.target_amount}
            className={inputClass}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-500">Para el (opcional)</span>
          <input
            name="target_date"
            type="date"
            defaultValue={editing?.target_date ?? undefined}
            className={inputClass}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-500">Lo ahorrado es</span>
          <select
            name="account_id"
            defaultValue={editing?.account_id ?? ""}
            className={inputClass}
          >
            <option value="">Lo que voy aportando a mano</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                El saldo de la cuenta {a.name}
              </option>
            ))}
          </select>
          <span className="text-xs text-zinc-500">
            Los aportes a mano son plata apartada: no mueven el saldo de ninguna cuenta. Si
            guardas los ahorros en una cuenta aparte, elígela y la meta sigue su saldo.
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
            {editing ? "Guardar cambios" : "Crear meta"}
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
