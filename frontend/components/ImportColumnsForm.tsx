"use client";

import { useState } from "react";
import type { ImportColumns } from "@/lib/api";
import { card } from "@/lib/styles";

type Role = keyof ImportColumns;

const ROLES: { value: Role; label: string }[] = [
  { value: "date", label: "Fecha" },
  { value: "description", label: "Descripción" },
  { value: "amount", label: "Importe" },
  { value: "debit", label: "Lo que sale" },
  { value: "credit", label: "Lo que entra" },
];

type Props = {
  sample: string[][];
  /** Lo que se había reconocido, para corregirlo */
  columns: ImportColumns | null;
  busy: boolean;
  onSubmit: (columns: ImportColumns) => void;
  /** Volver a la revisión sin cambiar nada (solo si ya había una) */
  onCancel?: () => void;
};

/** Las primeras filas del archivo con un selector sobre cada columna para decir qué es. */
export default function ImportColumnsForm({ sample, columns, busy, onSubmit, onCancel }: Props) {
  const [chosen, setChosen] = useState<ImportColumns>(columns ?? {});
  const [error, setError] = useState("");

  // Cada cosa está en una sola columna: elegirla en otra la quita de la anterior
  function choose(index: number, role: Role | "") {
    const next = Object.fromEntries(
      Object.entries(chosen).filter(([key, i]) => i !== index && key !== role),
    ) as ImportColumns;
    if (role) next[role] = index;
    // El importe va en una columna con signo o en dos separadas, no las dos cosas
    if (role === "amount") {
      delete next.debit;
      delete next.credit;
    } else if (role === "debit" || role === "credit") delete next.amount;
    setChosen(next);
    setError("");
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const hasAmount = [chosen.amount, chosen.debit, chosen.credit].some((i) => i !== undefined);
    if (chosen.date === undefined || chosen.description === undefined || !hasAmount)
      setError("Indica la fecha, la descripción y el importe");
    else onSubmit(chosen);
  }

  return (
    <form onSubmit={submit} className={`${card} space-y-4`}>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Elige sobre cada columna qué contiene. Si tu banco separa lo que sale de lo que entra, marca
        las dos; si usa una sola con signo, marca «Importe».
      </p>
      <div className="overflow-x-auto">
        <table className="text-left text-sm">
          <thead>
            <tr>
              {sample[0].map((_, index) => (
                <th key={index} className="p-1.5 font-normal">
                  <select
                    aria-label={`Columna ${index + 1}`}
                    value={ROLES.find((r) => chosen[r.value] === index)?.value ?? ""}
                    onChange={(e) => choose(index, e.target.value as Role | "")}
                    className="w-36 rounded-md border border-zinc-300 bg-background px-2 py-1.5 text-sm dark:border-zinc-700"
                  >
                    <option value="">No usar</option>
                    {ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sample.map((row, i) => (
              <tr key={i} className="border-t border-zinc-100 dark:border-zinc-800">
                {row.map((cell, j) => (
                  <td key={j} className="max-w-48 truncate p-1.5 text-zinc-600 dark:text-zinc-400">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p role="alert" className="text-sm text-red-600 empty:hidden dark:text-red-400">
        {error}
      </p>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy ? "Leyendo…" : "Continuar"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Volver
          </button>
        )}
      </div>
    </form>
  );
}
