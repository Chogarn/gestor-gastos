"use client";

import { useState } from "react";
import { Account, ApiError, Transfer, api, isUnauthorized } from "@/lib/api";
import { todayISO } from "@/lib/dates";
import Modal from "./Modal";

type Props = {
  /** Al menos dos: no se abre con menos */
  accounts: Account[];
  /** La transferencia a editar, o `null` para crear una */
  editing: Transfer | null;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
};

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

/** Pasar plata de una cuenta a otra (sacar del cajero, pagar la tarjeta...). No es un gasto
 * ni un ingreso: solo cambia el saldo de las dos cuentas. Entre cuentas de monedas distintas
 * (comprar dólares) pide además cuánto entra; vacío, el backend lo calcula con la cotización
 * del día. */
export default function TransferModal({
  accounts,
  editing,
  onClose,
  onSaved,
  onUnauthorized,
}: Props) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [fromId, setFromId] = useState(editing?.from_account_id ?? accounts[0]?.id);
  const [toId, setToId] = useState(editing?.to_account_id ?? accounts[1]?.id);
  const fromCurrency = accounts.find((a) => a.id === fromId)?.currency;
  const toCurrency = accounts.find((a) => a.id === toId)?.currency;
  const crossCurrency = fromCurrency !== toCurrency;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const input = {
      from_account_id: Number(data.get("from_account_id")),
      to_account_id: Number(data.get("to_account_id")),
      amount: String(data.get("amount")),
      date: String(data.get("date")),
      description: String(data.get("description") ?? ""),
      to_amount: crossCurrency ? String(data.get("to_amount") || "") || undefined : undefined,
    };
    if (input.from_account_id === input.to_account_id) {
      setError("Elige dos cuentas distintas");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (editing) await api.transfers.update(editing.id, input);
      else await api.transfers.create(input);
    } catch (err) {
      setSaving(false);
      if (isUnauthorized(err)) onUnauthorized();
      else setError(err instanceof ApiError ? err.message : "No se pudo guardar");
      return;
    }
    onSaved();
    onClose();
  }

  const mixed = accounts.some((a) => a.currency !== accounts[0]?.currency);
  const options = accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {mixed ? `${a.name} (${a.currency})` : a.name}
    </option>
  ));

  return (
    <Modal title={editing ? "Editar transferencia" : "Transferir entre cuentas"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          Desde
          <select
            name="from_account_id"
            defaultValue={editing?.from_account_id ?? accounts[0]?.id}
            onChange={(e) => setFromId(Number(e.target.value))}
            className={inputClass}
          >
            {options}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Hacia
          <select
            name="to_account_id"
            defaultValue={editing?.to_account_id ?? accounts[1]?.id}
            onChange={(e) => setToId(Number(e.target.value))}
            className={inputClass}
          >
            {options}
          </select>
        </label>
        <input
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          placeholder={crossCurrency ? `Monto que sale (${fromCurrency})` : "Monto"}
          aria-label={crossCurrency ? `Monto que sale, en ${fromCurrency}` : "Monto"}
          required
          defaultValue={editing?.amount}
          className={inputClass}
        />
        <input
          name="date"
          type="date"
          aria-label="Fecha"
          required
          defaultValue={editing?.date ?? todayISO()}
          className={inputClass}
        />
        <input
          name="description"
          placeholder="Descripción (opcional)"
          aria-label="Descripción"
          maxLength={200}
          defaultValue={editing?.description}
          className={`${inputClass} sm:col-span-2`}
        />

        {crossCurrency && (
          <label className="grid gap-1 text-sm sm:col-span-2">
            Monto que entra ({toCurrency})
            <input
              name="to_amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              // Al editar, lo que había entrado si sigue siendo el mismo par de monedas
              defaultValue={
                editing && editing.from_currency === fromCurrency && editing.to_currency === toCurrency
                  ? editing.to_amount
                  : undefined
              }
              className={inputClass}
            />
            <span className="text-xs text-zinc-500">
              Lo que te acreditaron. Si lo dejas vacío, se calcula con la cotización del día.
            </span>
          </label>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-600 sm:col-span-2">
            {error}
          </p>
        )}

        <div className="flex gap-2 sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {editing ? "Guardar cambios" : "Transferir"}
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
