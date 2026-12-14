"use client";

import { useEffect, useId, useState } from "react";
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
import { useFormatMoney, useUser } from "@/lib/user-context";
import AccountSelect from "./AccountSelect";
import RateField from "./RateField";
import { SparklesIcon } from "./icons";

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
  /** Si se pasa (solo al crear), propone la categoría según la descripción que se va
   * escribiendo, a partir de los movimientos anteriores del usuario; devuelve `null` si
   * no hay nada parecido. Nunca cambia una categoría elegida a mano. */
  suggestCategory?: (description: string) => Promise<number | null>;
  onCancel: () => void;
};

const inputBase = "rounded-md border bg-transparent px-3 py-2 text-sm";
const inputClass = `${inputBase} border-zinc-300 dark:border-zinc-700`;
// La categoría que eligió la app (sugerida), resaltada hasta que el usuario la toque
const suggestedClass = `${inputBase} border-emerald-500 dark:border-emerald-600`;

export default function TransactionForm({
  noun,
  categories,
  accounts,
  editing,
  onSubmit,
  onSubmitInstallments,
  suggestCategory,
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
  // Cuenta y fecha elegidas: de ellas depende si se pide cotización y cuál se propone
  const { user } = useUser();
  const defaultAccountId = editing?.account_id ?? accounts[0]?.id;
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? user.currency;
  const foreign = currency !== user.currency;
  // Al editar, la cotización guardada mientras no se cambie ni la moneda ni la fecha
  const keepRate =
    editing && editing.currency === currency && editing.date === date
      ? editing.exchange_rate
      : undefined;

  // Categoría: controlada para poder proponerla. `chosenId` undefined = la primera de la
  // lista (lo de siempre). Si el usuario toca el select, la sugerencia ya no la cambia más
  const [description, setDescription] = useState(editing?.description ?? "");
  const [chosenId, setChosenId] = useState<number | undefined>(editing?.category_id);
  const [touched, setTouched] = useState(false);
  const [suggestedId, setSuggestedId] = useState<number | null>(null);
  const categoryId = chosenId ?? categories[0]?.id;
  const suggestionId = useId();
  const showSuggestion = !touched && suggestedId !== null && suggestedId === categoryId;

  useEffect(() => {
    if (!suggestCategory || touched) return;
    const text = description.trim();
    let cancelled = false;
    // 300 ms sin teclear antes de preguntar, como la búsqueda de Movimientos
    const timer = setTimeout(async () => {
      let id: number | null = null;
      if (text) {
        try {
          id = await suggestCategory(text);
        } catch {
          return; // es solo una ayuda: si falla, el formulario sigue como estaba
        }
      }
      if (cancelled) return;
      // Una sugerencia que ya no está en la lista (categoría recién borrada) no cuenta.
      // Sin sugerencia se vuelve a la primera: lo que quedó elegido solo no debe quedar
      // como si lo hubiera elegido el usuario
      const valid = id !== null && categories.some((c) => c.id === id) ? id : null;
      setSuggestedId(valid);
      setChosenId(valid ?? undefined);
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [description, touched, suggestCategory, categories]);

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
          exchange_rate: foreign ? String(data.get("exchange_rate") || "") || undefined : undefined,
        });
      }
      if (!editing) {
        form.reset();
        setAmount("");
        setDate(todayISO());
        setAccountId(defaultAccountId);
        setDescription("");
        setChosenId(undefined);
        setTouched(false);
        setSuggestedId(null);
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
        onChange={(e) => setDescription(e.target.value)}
        className={`${inputClass} sm:col-span-2`}
      />
      <input
        name="amount"
        type="number"
        step="0.01"
        min="0.01"
        placeholder={`${inInstallments ? "Monto total" : "Monto"}${foreign ? ` (${currency})` : ""}`}
        aria-label={`${inInstallments ? "Monto total" : "Monto"}${foreign ? ` en ${currency}` : ""}`}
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
        onChange={(e) => setDate(e.target.value)}
        className={inputClass}
      />
      <div className={`flex flex-col ${accounts.length > 1 ? "" : "sm:col-span-2"}`}>
        <select
          name="category_id"
          required
          value={categoryId ?? ""}
          onChange={(e) => {
            setChosenId(Number(e.target.value));
            setTouched(true);
          }}
          aria-label="Categoría"
          aria-describedby={suggestCategory ? suggestionId : undefined}
          className={showSuggestion ? suggestedClass : inputClass}
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {/* Siempre montado (vacío si no hay sugerencia) para que el lector de pantalla
            anuncie el cambio de categoría cuando aparece */}
        {suggestCategory && (
          <p id={suggestionId} aria-live="polite" className="text-xs text-emerald-700 dark:text-emerald-400">
            {showSuggestion && (
              <span className="mt-1 flex items-center gap-1">
                <SparklesIcon />
                Según tus {noun}s anteriores
              </span>
            )}
          </p>
        )}
      </div>
      <AccountSelect
        accounts={accounts}
        defaultAccountId={editing?.account_id}
        // self-start: que no se estire cuando debajo de la categoría aparece la sugerencia
        className={`${inputClass} self-start`}
        onChange={setAccountId}
      />

      {/* Cuenta en otra moneda: cotización para pasarlo a la principal. En cuotas no: cada
          cuota se convierte sola con la cotización de su fecha */}
      {foreign && !inInstallments && date && (
        <RateField
          key={`${currency}-${date}`}
          from={currency}
          to={user.currency}
          date={date}
          amount={amount}
          initialRate={keepRate}
          className={inputClass}
        />
      )}
      {foreign && inInstallments && (
        <p className="text-xs text-zinc-500 sm:col-span-2">
          Cada cuota se pasa a {user.currency} con la cotización del día en que se carga.
        </p>
      )}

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
                  de {formatMoney(split[1], currency)}
                  {split[0] !== split[1] && <> (la primera, {formatMoney(split[0], currency)})</>}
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
