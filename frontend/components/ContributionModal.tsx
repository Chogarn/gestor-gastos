"use client";

import { useEffect, useState } from "react";
import { ApiError, GoalContribution, SavingsGoal, api, isUnauthorized } from "@/lib/api";
import { parseLocalDate, todayISO } from "@/lib/dates";
import { useFormatMoney } from "@/lib/user-context";
import { TrashIcon } from "./icons";
import Modal from "./Modal";
import { ListSkeleton } from "./Skeleton";
import { useConfirm, useToast } from "./Feedback";

type Props = {
  goal: SavingsGoal;
  /** Aportar suma; retirar carga el monto en negativo */
  mode: "deposit" | "withdraw";
  onClose: () => void;
  /** Hubo cambios (aporte, retiro o un borrado): recargar las metas */
  onChanged: () => void;
  onUnauthorized: () => void;
};

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

/**
 * Aportar a una meta o retirar de ella, con el historial de movimientos de la meta debajo
 * (cada uno se puede borrar). Solo para metas sin cuenta vinculada: las vinculadas siguen
 * el saldo de la cuenta y no tienen aportes.
 */
export default function ContributionModal({
  goal,
  mode,
  onClose,
  onChanged,
  onUnauthorized,
}: Props) {
  const confirm = useConfirm();
  const toast = useToast();
  const formatMoney = useFormatMoney();
  const [history, setHistory] = useState<GoalContribution[] | null>(null);
  const [saved, setSaved] = useState(goal.saved);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const withdraw = mode === "withdraw";

  useEffect(() => {
    let cancelled = false;
    api.goals
      .contributions(goal.id)
      .then((rows) => {
        if (!cancelled) setHistory(rows);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isUnauthorized(err)) onUnauthorized();
        else setError("No se pudo cargar el historial");
      });
    return () => {
      cancelled = true;
    };
  }, [goal.id, version, onUnauthorized]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const amount = String(data.get("amount"));
    setSaving(true);
    setError("");
    try {
      await api.goals.contribute(goal.id, {
        amount: withdraw ? `-${amount}` : amount,
        date: String(data.get("date")),
        note: String(data.get("note") || "") || null,
      });
    } catch (err) {
      setSaving(false);
      if (isUnauthorized(err)) onUnauthorized();
      else setError(err instanceof ApiError ? err.message : "No se pudo guardar");
      return;
    }
    onChanged();
    onClose();
  }

  async function remove(row: GoalContribution) {
    const what = Number(row.amount) < 0 ? "el retiro" : "el aporte";
    if (!(await confirm({ title: `¿Borrar ${what} de ${formatMoney(Math.abs(Number(row.amount)), goal.currency)}?` }))) {
      return;
    }
    try {
      const updated = await api.goals.removeContribution(goal.id, row.id);
      setSaved(updated.saved);
    } catch (err) {
      if (isUnauthorized(err)) onUnauthorized();
      // 400: borrarlo dejaría lo ahorrado en negativo; el backend explica qué hacer
      else setError(err instanceof ApiError ? err.message : "No se pudo borrar");
      return;
    }
    setError("");
    setVersion((v) => v + 1);
    onChanged();
    toast({ message: Number(row.amount) < 0 ? "Retiro borrado" : "Aporte borrado" });
  }

  return (
    <Modal
      title={withdraw ? `Retirar de ${goal.name}` : `Aportar a ${goal.name}`}
      onClose={onClose}
    >
      <p className="mb-3 text-sm text-zinc-500">
        Ahorrado: <span className="font-medium tabular-nums">{formatMoney(saved, goal.currency)}</span> de{" "}
        <span className="tabular-nums">{formatMoney(goal.target_amount, goal.currency)}</span>
      </p>
      <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
        <input
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          max={withdraw ? saved : undefined}
          placeholder="Monto"
          aria-label="Monto"
          required
          className={inputClass}
        />
        <input
          name="date"
          type="date"
          aria-label="Fecha"
          required
          defaultValue={todayISO()}
          className={inputClass}
        />
        <input
          name="note"
          placeholder="Nota (opcional)"
          aria-label="Nota"
          maxLength={200}
          className={`${inputClass} sm:col-span-2`}
        />

        {error && (
          <p role="alert" className="text-sm text-red-600 sm:col-span-2">
            {error}
          </p>
        )}

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {withdraw ? "Retirar" : "Aportar"}
          </button>
        </div>
      </form>

      <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <h3 className="mb-2 text-sm text-zinc-500">Historial</h3>
        {history === null ? (
          <ListSkeleton rows={2} />
        ) : history.length === 0 ? (
          <p className="text-sm text-zinc-500">Todavía no hay aportes.</p>
        ) : (
          <ul className="max-h-48 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-900">
            {history.map((row) => {
              const amount = Number(row.amount);
              return (
                <li key={row.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-20 shrink-0 text-xs text-zinc-500 tabular-nums">
                    {parseLocalDate(row.date).toLocaleDateString("es")}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-zinc-600 dark:text-zinc-400">
                    {row.note ?? (amount < 0 ? "Retiro" : "Aporte")}
                  </span>
                  <span
                    className={`font-medium tabular-nums ${
                      amount < 0 ? "text-rose-600" : "text-emerald-600"
                    }`}
                  >
                    {amount < 0 ? "−" : "+"}
                    {formatMoney(Math.abs(amount), goal.currency)}
                  </span>
                  <button
                    onClick={() => remove(row)}
                    aria-label={`Borrar ${amount < 0 ? "retiro" : "aporte"} del ${parseLocalDate(row.date).toLocaleDateString("es")}`}
                    className="rounded-md p-1.5 text-red-600 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                  >
                    <TrashIcon />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
