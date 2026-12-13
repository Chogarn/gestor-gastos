"use client";

import { useState } from "react";
import {
  ApiError,
  Category,
  InstallmentPlan,
  InstallmentPlanInput,
  api,
  isUnauthorized,
} from "@/lib/api";
import { useAccounts } from "@/lib/accounts";
import { todayISO } from "@/lib/dates";
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS, splitInstallments } from "@/lib/installments";
import { useFormatMoney } from "@/lib/user-context";
import AccountSelect from "./AccountSelect";
import Modal from "./Modal";
import { FormSkeleton } from "./Skeleton";

type Props = {
  /** Categorías de gasto */
  categories: Category[];
  /** La compra a editar, o `null` para crear una nueva */
  editing: InstallmentPlan | null;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
};

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

/** Diálogo para crear o editar una compra en cuotas. Editar recalcula todas las cuotas. */
export default function InstallmentModal({
  categories,
  editing,
  onClose,
  onSaved,
  onUnauthorized,
}: Props) {
  const accounts = useAccounts();
  const formatMoney = useFormatMoney();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Solo para el adelanto del monto de cada cuota; el formulario sigue sin controlar
  const [total, setTotal] = useState(editing?.total_amount ?? "");
  const [count, setCount] = useState(editing?.installments ?? 3);
  const split = splitInstallments(total, count);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const body: InstallmentPlanInput = {
      description: String(data.get("description")),
      total_amount: String(data.get("total_amount")),
      installments: Number(data.get("installments")),
      first_date: String(data.get("first_date")),
      category_id: Number(data.get("category_id")),
      account_id: Number(data.get("account_id")) || undefined,
    };
    setSaving(true);
    setError("");
    try {
      if (editing) await api.installments.update(editing.id, body);
      else await api.installments.create(body);
    } catch (err) {
      setSaving(false);
      if (isUnauthorized(err)) return onUnauthorized();
      setError(err instanceof ApiError ? err.message : "No se pudo guardar");
      return;
    }
    onSaved();
    onClose();
  }

  return (
    <Modal title={editing ? "Editar compra en cuotas" : "Nueva compra en cuotas"} onClose={onClose}>
      {accounts === null ? (
        <FormSkeleton fields={5} />
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
          {/* autoFocus: el formulario se monta cuando cargan las cuentas (ver TransactionForm) */}
          <input
            name="description"
            placeholder="Descripción"
            autoFocus
            required
            maxLength={200}
            defaultValue={editing?.description}
            className={`${inputClass} sm:col-span-2`}
          />
          <input
            name="total_amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="Monto total"
            aria-label="Monto total"
            required
            defaultValue={editing?.total_amount}
            onChange={(e) => setTotal(e.target.value)}
            className={inputClass}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              name="installments"
              type="number"
              min={MIN_INSTALLMENTS}
              max={MAX_INSTALLMENTS}
              step="1"
              required
              defaultValue={editing?.installments ?? 3}
              onChange={(e) => setCount(Number(e.target.value))}
              className={`${inputClass} w-20`}
            />
            cuotas
          </label>
          {split && (
            <p className="text-sm text-zinc-500 sm:col-span-2">
              {count} cuotas de {formatMoney(split[1], editing?.currency)}
              {split[0] !== split[1] && <> (la primera, {formatMoney(split[0], editing?.currency)})</>}
            </p>
          )}
          <label className="grid gap-1 text-sm">
            <span className="text-zinc-500">Fecha de compra</span>
            <input
              name="first_date"
              type="date"
              required
              defaultValue={editing?.first_date ?? todayISO()}
              className={inputClass}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-zinc-500">Categoría</span>
            <select
              name="category_id"
              required
              defaultValue={editing?.category_id}
              className={inputClass}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <AccountSelect
            accounts={accounts}
            defaultAccountId={editing?.account_id}
            className={`${inputClass} sm:col-span-2`}
          />

          {editing && editing.generated > 0 && (
            <p className="text-xs text-zinc-500 sm:col-span-2">
              Al guardar se recalculan las {editing.generated} cuotas ya cargadas (si editaste
              alguna a mano, ese cambio se pierde).
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-600 sm:col-span-2">
              {error}
            </p>
          )}

          <div className="flex gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={saving || categories.length === 0}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {editing ? "Guardar cambios" : "Añadir compra en cuotas"}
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
      )}
    </Modal>
  );
}
