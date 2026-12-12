"use client";

import { useState } from "react";
import {
  Account,
  ApiError,
  Category,
  InstallmentPlanInput,
  Transaction,
  TransactionInput,
} from "@/lib/api";
import { todayISO } from "@/lib/dates";
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS, splitInstallments } from "@/lib/installments";
import { useFormatMoney } from "@/lib/user-context";
import AccountSelect from "./AccountSelect";

type Props = {
  /** Sustantivo para los textos del botón: "gasto" o "ingreso". */
  noun: string;
  categories: Category[];
  accounts: Account[];
  editing: Transaction | null;
  onSubmit: (data: TransactionInput) => Promise<void>;
  /** Si se pasa (solo al crear un gasto), aparece la opción "Pagar en cuotas": el monto
   * pasa a ser el total y se crea una compra en cuotas en vez de un gasto. */
  onSubmitInstallments?: (data: InstallmentPlanInput) => Promise<void>;
  onCancel: () => void;
};

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export default function TransactionForm({
  noun,
  categories,
  accounts,
  editing,
  onSubmit,
  onSubmitInstallments,
  onCancel,
}: Props) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const formatMoney = useFormatMoney();
  // Solo para el adelanto "6 cuotas de $200": el formulario en sí sigue sin controlar
  const [inInstallments, setInInstallments] = useState(false);
  const [installments, setInstallments] = useState(3);
  const [amount, setAmount] = useState(editing?.amount ?? "");
  const canSplit = Boolean(onSubmitInstallments) && !editing;
  const split = inInstallments ? splitInstallments(amount, installments) : null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setError("");
    const common = {
      description: String(data.get("description")),
      category_id: Number(data.get("category_id")),
      account_id: Number(data.get("account_id")) || undefined,
    };
    try {
      if (canSplit && inInstallments && onSubmitInstallments) {
        await onSubmitInstallments({
          ...common,
          total_amount: String(data.get("amount")),
          installments,
          first_date: String(data.get("date")),
        });
      } else {
        await onSubmit({
          ...common,
          amount: String(data.get("amount")),
          date: String(data.get("date")),
        });
      }
      if (!editing) {
        form.reset();
        setAmount("");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  return (
    // key fuerza a React a recrear el form (y sus valores) al cambiar de movimiento
    <form
      key={editing?.id ?? "new"}
      onSubmit={handleSubmit}
      className="grid gap-3 sm:grid-cols-2"
    >
      {/* autoFocus: el formulario se monta recién cuando cargan las cuentas, después de que
          Modal.tsx ya intentó enfocar su primer campo (y no había ninguno todavía) */}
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
        name="amount"
        type="number"
        step="0.01"
        min="0.01"
        placeholder={inInstallments ? "Monto total" : "Monto"}
        aria-label={inInstallments ? "Monto total" : "Monto"}
        required
        defaultValue={editing?.amount}
        onChange={(e) => setAmount(e.target.value)}
        className={inputClass}
      />
      <input
        name="date"
        type="date"
        required
        defaultValue={editing?.date ?? todayISO()}
        className={inputClass}
      />
      <select
        name="category_id"
        required
        defaultValue={editing?.category_id}
        aria-label="Categoría"
        className={`${inputClass} ${accounts.length > 1 ? "" : "sm:col-span-2"}`}
      >
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <AccountSelect
        accounts={accounts}
        defaultAccountId={editing?.account_id}
        className={inputClass}
      />

      {canSplit && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm sm:col-span-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={inInstallments}
              onChange={(e) => setInInstallments(e.target.checked)}
            />
            Pagar en cuotas
          </label>
          {inInstallments && (
            <>
              <label className="flex items-center gap-2">
                <input
                  type="number"
                  min={MIN_INSTALLMENTS}
                  max={MAX_INSTALLMENTS}
                  step="1"
                  required
                  value={installments}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                  className={`${inputClass} w-20`}
                />
                cuotas
              </label>
              {split && (
                <span className="text-zinc-500">
                  de {formatMoney(split[1])}
                  {split[0] !== split[1] && <> (la primera, {formatMoney(split[0])})</>}
                </span>
              )}
              <p className="w-full text-xs text-zinc-500">
                La primera cuota se carga en la fecha elegida y las demás el mismo día de cada
                mes siguiente, a medida que llegan.
              </p>
            </>
          )}
        </div>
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
          {editing ? "Guardar cambios" : inInstallments ? "Añadir compra en cuotas" : `Añadir ${noun}`}
        </button>
        {editing && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
