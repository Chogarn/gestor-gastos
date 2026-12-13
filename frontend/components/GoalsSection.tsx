"use client";

import { useState } from "react";
import { Account, ApiError, SavingsGoal, api, isUnauthorized } from "@/lib/api";
import { parseLocalDate } from "@/lib/dates";
import { useFormatMoney } from "@/lib/user-context";
import ContributionModal from "./ContributionModal";
import GoalModal from "./GoalModal";
import { PencilIcon, TargetIcon, TrashIcon } from "./icons";
import { useConfirm, useToast } from "./Feedback";
import ProgressRing from "./ProgressRing";
import EmptyState from "./EmptyState";

type Props = {
  goals: SavingsGoal[];
  accounts: Account[];
  /** Recargar metas y cuentas (lo ahorrado de una meta vinculada depende del saldo) */
  onChanged: () => void;
  onUnauthorized: () => void;
  onError: (message: string) => void;
};

const primaryButton =
  "rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700";
const smallButton =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
const editButton =
  "rounded-md p-1.5 text-emerald-700 hover:bg-zinc-100 dark:text-emerald-400 dark:hover:bg-zinc-900";
const deleteButton = "rounded-md p-1.5 text-red-600 hover:bg-zinc-100 dark:hover:bg-zinc-900";

const formatDate = (iso: string) => parseLocalDate(iso).toLocaleDateString("es");

/**
 * Metas de ahorro, al pie de la página Cuentas: una tarjeta por meta con su barra de
 * progreso, cuánto falta y cuánto ahorrar por mes si tiene fecha. Los datos vienen de
 * `AccountsView` (que pide metas y cuentas juntas: una meta vinculada sigue el saldo de una
 * cuenta, así que una transferencia cambia las dos cosas).
 */
export default function GoalsSection({
  goals,
  accounts,
  onChanged,
  onUnauthorized,
  onError,
}: Props) {
  const confirm = useConfirm();
  const toast = useToast();
  const formatMoney = useFormatMoney();
  const [editing, setEditing] = useState<SavingsGoal | "new" | null>(null);
  const [contributing, setContributing] = useState<{
    goal: SavingsGoal;
    mode: "deposit" | "withdraw";
  } | null>(null);

  async function remove(goal: SavingsGoal) {
    const message = goal.account_id ? undefined : "Se borran también sus aportes.";
    if (!(await confirm({ title: `¿Borrar la meta "${goal.name}"?`, message }))) return;
    try {
      await api.goals.remove(goal.id);
    } catch (err) {
      if (isUnauthorized(err)) onUnauthorized();
      else onError(err instanceof ApiError ? err.message : "No se pudo borrar");
      return;
    }
    onChanged();
    toast({ message: `Meta "${goal.name}" borrada` });
  }

  return (
    <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="mb-1 font-medium">Metas de ahorro</h2>
          <p className="text-sm text-zinc-500">
            Cuánto quieres juntar y para cuándo. Lo apartado no cuenta como gasto.
          </p>
        </div>
        <button onClick={() => setEditing("new")} className={primaryButton}>
          + Nueva meta
        </button>
      </div>

      {goals.length === 0 ? (
        <EmptyState
          icon={<TargetIcon />}
          title="Todavía no hay metas"
          description="Ponle nombre y monto a lo que quieres juntar (vacaciones, un fondo de emergencia) y sigue cuánto te falta."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {goals.map((goal) => {
            const saved = Number(goal.saved);
            return (
              <li
                key={goal.id}
                className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-medium">{goal.name}</h3>
                    {goal.completed ? (
                      <p className="text-xs font-medium text-emerald-600">¡Meta cumplida!</p>
                    ) : goal.overdue ? (
                      <p className="text-xs font-medium text-amber-600">
                        Venció el {formatDate(goal.target_date!)}
                      </p>
                    ) : goal.target_date ? (
                      <p className="text-xs text-zinc-500">Para el {formatDate(goal.target_date)}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0">
                    <button
                      onClick={() => setEditing(goal)}
                      aria-label={`Editar ${goal.name}`}
                      className={editButton}
                    >
                      <PencilIcon />
                    </button>
                    <button
                      onClick={() => remove(goal)}
                      aria-label={`Borrar ${goal.name}`}
                      className={deleteButton}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-4">
                  <ProgressRing
                    value={goal.progress}
                    label={`Progreso de ${goal.name}`}
                    colorClass={goal.overdue && !goal.completed ? "stroke-amber-500" : "stroke-emerald-500"}
                  />
                  <div className="min-w-0 text-sm tabular-nums">
                    <p>
                      <span className="text-lg font-semibold">{formatMoney(saved, goal.currency)}</span>{" "}
                      <span className="text-zinc-500">de {formatMoney(goal.target_amount, goal.currency)}</span>
                    </p>
                    {!goal.completed && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Faltan {formatMoney(goal.remaining, goal.currency)}
                      </p>
                    )}
                    {goal.monthly_needed && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Ahorra {formatMoney(goal.monthly_needed, goal.currency)} por mes para llegar
                      </p>
                    )}
                  </div>
                </div>

                {goal.account_id ? (
                  <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                    Sigue el saldo de <span className="font-medium">{goal.account}</span>: para
                    ahorrar, transfiere a esa cuenta.
                  </p>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button
                      onClick={() => setContributing({ goal, mode: "deposit" })}
                      className={smallButton}
                    >
                      + Aportar
                    </button>
                    <button
                      onClick={() => setContributing({ goal, mode: "withdraw" })}
                      disabled={saved <= 0}
                      className={smallButton}
                    >
                      Retirar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <GoalModal
          editing={editing === "new" ? null : editing}
          accounts={accounts}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
          onUnauthorized={onUnauthorized}
        />
      )}
      {contributing && (
        <ContributionModal
          goal={contributing.goal}
          mode={contributing.mode}
          onClose={() => setContributing(null)}
          onChanged={onChanged}
          onUnauthorized={onUnauthorized}
        />
      )}
    </section>
  );
}
