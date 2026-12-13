"use client";

import { useState } from "react";
import {
  Account,
  ApiError,
  Category,
  Frequency,
  Kind,
  RecurringInput,
  RecurringTransaction,
} from "@/lib/api";
import { FREQUENCY_LABELS, MONTHS, WEEKDAYS, defaultStart } from "@/lib/recurrence";
import AccountSelect from "./AccountSelect";

type Props = {
  /** Sustantivo para los textos del botón: "gasto" o "ingreso". */
  noun: string;
  kind: Kind;
  categories: Category[];
  accounts: Account[];
  editing: RecurringTransaction | null;
  onSubmit: (data: RecurringInput) => Promise<void>;
  onCancel: () => void;
};

type EndMode = "never" | "date" | "count";

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";
const labelClass = "grid gap-1 text-sm";
const labelText = "text-zinc-500";

const FREQUENCIES: Frequency[] = ["weekly", "monthly", "yearly"];

function initialEndMode(editing: RecurringTransaction | null): EndMode {
  if (editing?.end_date) return "date";
  if (editing?.max_occurrences) return "count";
  return "never";
}

/**
 * Alta/edición de una recurrente: frecuencia (semanal, mensual o anual) con su día, desde
 * cuándo y hasta cuándo (nunca, una fecha o N veces). Frecuencia, inicio y fin son estado
 * controlado porque cambian qué campos se ven; el resto se lee del formulario al enviar.
 */
export default function RecurringForm({
  noun,
  kind,
  categories,
  accounts,
  editing,
  onSubmit,
  onCancel,
}: Props) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [frequency, setFrequency] = useState<Frequency>(editing?.frequency ?? "monthly");
  const [startDate, setStartDate] = useState(editing?.start_date ?? defaultStart("monthly"));
  // Mientras no se toque a mano, el inicio de una nueva sigue a la frecuencia (lunes de esta
  // semana o día 1 de este mes, como el backend), así la repetición actual se genera ya.
  const [startTouched, setStartTouched] = useState(false);
  const [endMode, setEndMode] = useState<EndMode>(initialEndMode(editing));

  function changeFrequency(next: Frequency) {
    setFrequency(next);
    if (!editing && !startTouched) setStartDate(defaultStart(next));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const number = (name: string) => Number(data.get(name));
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        amount: String(data.get("amount")),
        description: String(data.get("description")),
        category_id: number("category_id"),
        frequency,
        day_of_month: frequency === "weekly" ? null : number("day_of_month"),
        day_of_week: frequency === "weekly" ? number("day_of_week") : null,
        month_of_year: frequency === "yearly" ? number("month_of_year") : null,
        start_date: startDate,
        end_date: endMode === "date" ? String(data.get("end_date")) : null,
        max_occurrences: endMode === "count" ? number("max_occurrences") : null,
        account_id: number("account_id") || undefined,
        kind,
        // Pausar/reanudar se hace desde la lista, no desde este formulario.
        active: editing?.active ?? true,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  const dayOfMonthInput = (
    <input
      name="day_of_month"
      type="number"
      inputMode="numeric"
      min={1}
      max={31}
      step={1}
      required
      defaultValue={editing?.day_of_month ?? undefined}
      className={inputClass}
    />
  );

  return (
    // key fuerza a React a recrear el form (y sus valores) al cambiar de plantilla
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
        aria-label="Descripción"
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
        placeholder="Monto"
        aria-label="Monto"
        required
        defaultValue={editing?.amount}
        className={inputClass}
      />
      <select
        name="category_id"
        required
        defaultValue={editing?.category_id}
        aria-label="Categoría"
        className={inputClass}
      >
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      <label className={labelClass}>
        <span className={labelText}>Se repite</span>
        <select
          value={frequency}
          onChange={(e) => changeFrequency(e.target.value as Frequency)}
          className={inputClass}
        >
          {FREQUENCIES.map((f) => (
            <option key={f} value={f}>
              {FREQUENCY_LABELS[f]}
            </option>
          ))}
        </select>
      </label>

      {frequency === "weekly" && (
        <label className={labelClass}>
          <span className={labelText}>Día de la semana</span>
          <select
            name="day_of_week"
            defaultValue={editing?.day_of_week ?? 0}
            className={inputClass}
          >
            {WEEKDAYS.map((day, index) => (
              <option key={day} value={index}>
                {day.charAt(0).toUpperCase() + day.slice(1)}
              </option>
            ))}
          </select>
        </label>
      )}
      {frequency === "monthly" && (
        <label className={labelClass}>
          <span className={labelText}>Día del mes (1-31)</span>
          {dayOfMonthInput}
        </label>
      )}
      {frequency === "yearly" && (
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <label className={labelClass}>
            <span className={labelText}>Día</span>
            {dayOfMonthInput}
          </label>
          <label className={labelClass}>
            <span className={labelText}>Mes</span>
            <select
              name="month_of_year"
              defaultValue={editing?.month_of_year ?? new Date().getMonth() + 1}
              className={inputClass}
            >
              {MONTHS.map((month, index) => (
                <option key={month} value={index + 1}>
                  {month.charAt(0).toUpperCase() + month.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <label className={labelClass}>
        <span className={labelText}>Empieza</span>
        <input
          type="date"
          required
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            setStartTouched(true);
          }}
          className={inputClass}
        />
      </label>
      <label className={labelClass}>
        <span className={labelText}>Termina</span>
        <select
          value={endMode}
          onChange={(e) => setEndMode(e.target.value as EndMode)}
          className={inputClass}
        >
          <option value="never">Nunca</option>
          <option value="date">En una fecha</option>
          <option value="count">Después de N veces</option>
        </select>
      </label>

      {endMode === "date" && (
        <label className={labelClass}>
          <span className={labelText}>Última fecha (inclusive)</span>
          <input
            name="end_date"
            type="date"
            required
            min={startDate}
            defaultValue={editing?.end_date ?? undefined}
            className={inputClass}
          />
        </label>
      )}
      {endMode === "count" && (
        <label className={labelClass}>
          <span className={labelText}>Cantidad de veces</span>
          <input
            name="max_occurrences"
            type="number"
            inputMode="numeric"
            min={1}
            max={1000}
            step={1}
            required
            defaultValue={editing?.max_occurrences ?? undefined}
            className={inputClass}
          />
        </label>
      )}

      <AccountSelect
        accounts={accounts}
        defaultAccountId={editing?.account_id}
        className={inputClass}
      />

      <p className="text-xs text-zinc-500 sm:col-span-2">
        {frequency === "weekly"
          ? "Se carga una vez por semana; la de esta semana aparece apenas empieza la semana."
          : "Si el mes no tiene ese día (por ejemplo el 31 en uno de 30), se carga el último día del mes. La de este mes aparece apenas empieza el mes."}
      </p>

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
          {editing ? "Guardar cambios" : `Añadir ${noun} recurrente`}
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
