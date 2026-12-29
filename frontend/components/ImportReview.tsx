"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Account, Category, ImportItem, ImportPreview, ImportRow, Kind } from "@/lib/api";
import { parseLocalDate } from "@/lib/dates";
import {
  Decision,
  Group,
  countMovements,
  groupRows,
  initialDecision,
  isIncomplete,
  toItems,
} from "@/lib/import-review";
import { card } from "@/lib/styles";
import { useFormatMoney } from "@/lib/user-context";
import EmptyState from "./EmptyState";
import { ListIcon } from "./icons";

type Props = {
  preview: ImportPreview;
  rows: ImportRow[];
  categories: Category[];
  account: Account;
  /** Las demás cuentas del usuario, para los pagos entre cuentas propias */
  others: Account[];
  busy: boolean;
  onChooseColumns: () => void;
  onInvert: () => void;
  onSave: (items: ImportItem[]) => void;
};

const linkButton = "font-medium text-emerald-700 hover:underline dark:text-emerald-400";
const selectClass =
  "min-w-0 rounded-md border bg-background px-2 py-1.5 text-sm";
const selectBorder = (missing: boolean) =>
  missing ? "border-red-500 dark:border-red-500" : "border-zinc-300 dark:border-zinc-700";

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" }).format(
    parseLocalDate(iso),
  );

/**
 * Revisar el resumen antes de guardarlo (el diseño que eligió el usuario: mezcla de "primero lo
 * dudoso" y "agrupado por comercio"). Arriba, una tarjeta por cada cosa que la app no pudo
 * resolver; abajo, lo listo, una línea por comercio que se abre para ver cada movimiento.
 */
export default function ImportReview({
  preview,
  rows,
  categories,
  account,
  others,
  busy,
  onChooseColumns,
  onInvert,
  onSave,
}: Props) {
  const [decisions, setDecisions] = useState<Decision[]>(() =>
    rows.map((row) => initialDecision(row, others)),
  );
  // Se intentó importar faltando algo: recién ahí se marca en rojo
  const [showMissing, setShowMissing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupRows(rows), [rows]);

  const change = (indexes: number[], patch: Partial<Decision>) =>
    setDecisions((prev) => {
      const next = [...prev];
      for (const i of indexes) next[i] = { ...next[i], ...patch };
      return next;
    });

  const pending = groups.filter((g) => g.reason !== null);
  const ready = groups.filter((g) => g.reason === null);
  const count = (list: Group[]) => list.reduce((sum, g) => sum + g.indexes.length, 0);
  const missing = decisions.filter(isIncomplete).length;
  const selected = decisions.filter((d) => d.action !== "skip").length;

  function submit() {
    if (missing > 0) {
      setShowMissing(true);
      const first = rootRef.current?.querySelector<HTMLElement>("[data-missing] select");
      first?.scrollIntoView({ block: "center" });
      first?.focus({ preventScroll: true });
      return;
    }
    onSave(toItems(rows, decisions));
  }

  const shared = { rows, decisions, categories, others, currency: account.currency, showMissing, onChange: change };

  if (rows.length === 0) {
    return (
      <section className={card}>
        <EmptyState
          icon={<ListIcon />}
          title="No encontramos movimientos en el archivo"
          description="Puede que hayamos leído mal las columnas."
          action={
            <button type="button" onClick={onChooseColumns} className={`text-sm ${linkButton}`}>
              Elegir las columnas
            </button>
          }
        />
      </section>
    );
  }

  return (
    <div ref={rootRef} className="space-y-4">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
        {preview.positive && (
          <span>
            ¿Gastos e ingresos al revés?{" "}
            <button type="button" onClick={onInvert} disabled={busy} className={linkButton}>
              Invertir
            </button>
          </span>
        )}
        <span>
          ¿Datos mal leídos?{" "}
          <button type="button" onClick={onChooseColumns} disabled={busy} className={linkButton}>
            Elegir columnas
          </button>
        </span>
      </div>

      {preview.skipped > 0 && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {preview.skipped === 1
            ? "Dejamos fuera 1 fila que tiene fecha pero no un importe que entendamos."
            : `Dejamos fuera ${preview.skipped} filas que tienen fecha pero no un importe que entendamos.`}
        </p>
      )}

      {pending.length > 0 && (
        <section className={card} aria-labelledby="para-revisar">
          <h2 id="para-revisar" className="font-medium">
            Para revisar ({count(pending)})
          </h2>
          <BulkCategory groups={pending} decisions={decisions} categories={categories} onChange={change} />
          <ul className="mt-3 space-y-3">
            {pending.map((group) => (
              <PendingCard key={group.key} group={group} {...shared} />
            ))}
          </ul>
        </section>
      )}

      {ready.length > 0 && (
        <section className={card} aria-labelledby="listos">
          <h2 id="listos" className="font-medium">
            Listos ({count(ready)})
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Ya tienen categoría. Puedes cambiarla o abrir cada comercio para ver sus movimientos.
          </p>
          <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
            {ready.map((group) => (
              <ReadyRow key={group.key} group={group} {...shared} />
            ))}
          </ul>
        </section>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-zinc-200 bg-background px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:mx-0 sm:rounded-t-xl sm:border-x dark:border-zinc-800">
        <p aria-live="polite" className="text-sm text-zinc-600 dark:text-zinc-400">
          {missing > 0 && `Falta completar ${countMovements(missing)}`}
        </p>
        <button
          type="button"
          onClick={submit}
          disabled={busy || selected === 0}
          className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
        >
          {busy ? "Un momento…" : `Importar ${countMovements(selected)}`}
        </button>
      </div>
    </div>
  );
}

type GroupProps = {
  group: Group;
  rows: ImportRow[];
  decisions: Decision[];
  categories: Category[];
  others: Account[];
  currency: string;
  showMissing: boolean;
  onChange: (indexes: number[], patch: Partial<Decision>) => void;
};

/** Total del grupo con su signo. En centavos, para no arrastrar errores de coma flotante. */
function GroupAmount({ group, rows, currency }: Pick<GroupProps, "group" | "rows" | "currency">) {
  const formatMoney = useFormatMoney();
  const cents = group.indexes.reduce((sum, i) => sum + Math.round(Number(rows[i].amount) * 100), 0);
  return <Amount kind={group.kind} text={formatMoney(cents / 100, currency)} />;
}

function Amount({ kind, text }: { kind: Kind; text: string }) {
  return (
    <span
      className={`shrink-0 text-sm font-medium tabular-nums ${
        kind === "income" ? "text-emerald-700 dark:text-emerald-400" : ""
      }`}
    >
      {kind === "income" ? "+" : "−"}
      {text}
    </span>
  );
}

/** El valor que comparten todos los del grupo, o `undefined` si son distintos */
function common<K extends keyof Decision>(group: Group, decisions: Decision[], key: K) {
  const values = new Set(group.indexes.map((i) => decisions[i][key]));
  return values.size === 1 ? decisions[group.indexes[0]][key] : undefined;
}

function CategorySelect({
  group,
  decisions,
  categories,
  showMissing,
  onChange,
  className = "",
}: Pick<GroupProps, "group" | "decisions" | "categories" | "showMissing" | "onChange"> & {
  className?: string;
}) {
  const value = common(group, decisions, "categoryId");
  return (
    <select
      aria-label={`Categoría de ${group.merchant}`}
      value={value ?? ""}
      onChange={(e) => onChange(group.indexes, { categoryId: Number(e.target.value) })}
      className={`${selectClass} ${selectBorder(showMissing && value === null)} ${className}`}
    >
      <option value="" disabled>
        {value === undefined ? "Varias" : "Elegir categoría"}
      </option>
      {categories
        .filter((c) => c.kind === group.kind)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.icon ? `${c.icon} ${c.name}` : c.name}
          </option>
        ))}
    </select>
  );
}

function explain(group: Group, rows: ImportRow[]) {
  const first = rows[group.indexes[0]];
  const many = group.indexes.length > 1;
  if (group.reason === "duplicate" && first.duplicate) {
    const { source, date, description } = first.duplicate;
    if (many) return "Parece que ya los tienes cargados";
    if (source === "generated") return `Ya está en tus recurrentes o cuotas (${shortDate(date)})`;
    if (source === "transfer") return `Ya está como transferencia (${shortDate(date)})`;
    return `Ya tienes «${description}» por el mismo importe (${shortDate(date)})`;
  }
  if (group.reason === "transfer") return "Parece un pago entre tus cuentas";
  return "No sabemos qué categoría es";
}

function PendingCard(props: GroupProps) {
  const { group, rows, decisions, others, currency, showMissing, onChange } = props;
  // Sin contar los que se dejaron fuera uno por uno, salvo que sean todos
  const actions = new Set(group.indexes.map((i) => decisions[i].action));
  if (actions.size > 1) actions.delete("skip");
  const action = actions.size === 1 ? [...actions][0] : undefined;
  const other = common(group, decisions, "otherAccountId");
  const incomplete = group.indexes.some((i) => isIncomplete(decisions[i]));
  const noun = group.kind === "expense" ? "gasto" : "ingreso";
  const options: { value: Decision["action"]; label: string }[] = [
    {
      value: "save",
      label: group.reason === "duplicate" ? "Importar igual" : `Es un ${noun}`,
    },
    ...(others.length > 0 && group.reason !== "duplicate"
      ? [{ value: "transfer" as const, label: "Entre mis cuentas" }]
      : []),
    { value: "skip", label: "No importar" },
  ];
  return (
    <li
      data-missing={incomplete || undefined}
      className="rounded-lg border border-amber-300 p-3 dark:border-amber-800"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-medium">
          {group.merchant}
          {group.indexes.length > 1 && (
            <span className="font-normal text-zinc-500"> · {countMovements(group.indexes.length)}</span>
          )}
        </p>
        <GroupAmount group={group} rows={rows} currency={currency} />
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{explain(group, rows)}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={`Qué hacer con ${group.merchant}`}
          className="flex overflow-hidden rounded-md border border-zinc-300 text-sm dark:border-zinc-700"
        >
          {options.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={action === value}
              onClick={() => onChange(group.indexes, { action: value })}
              className={`px-2.5 py-1.5 ${
                action === value
                  ? "bg-emerald-600 text-white"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {action === "save" && <CategorySelect {...props} />}
        {action === "transfer" && (
          <select
            aria-label={group.kind === "expense" ? "Cuenta a la que va" : "Cuenta de la que viene"}
            value={other ?? ""}
            onChange={(e) => onChange(group.indexes, { otherAccountId: Number(e.target.value) })}
            className={`${selectClass} ${selectBorder(showMissing && other === null)}`}
          >
            <option value="" disabled>
              {group.kind === "expense" ? "¿A qué cuenta va?" : "¿De qué cuenta viene?"}
            </option>
            {others.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <Details {...props} />
    </li>
  );
}

function ReadyRow(props: GroupProps) {
  const { group, rows, decisions, currency, onChange } = props;
  const on = group.indexes.filter((i) => decisions[i].action !== "skip").length;
  const incomplete = group.indexes.some((i) => isIncomplete(decisions[i]));
  return (
    <li data-missing={incomplete || undefined} className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex min-w-0 flex-1 basis-40 items-center gap-3">
          <input
            type="checkbox"
            checked={on === group.indexes.length}
            // A medias: se importan solo algunos de este comercio
            ref={(el) => {
              if (el) el.indeterminate = on > 0 && on < group.indexes.length;
            }}
            onChange={(e) =>
              onChange(group.indexes, { action: e.target.checked ? "save" : "skip" })
            }
            className="size-4 shrink-0 accent-emerald-600"
          />
          <span className="min-w-0 truncate text-sm font-medium">{group.merchant}</span>
        </label>
        <GroupAmount group={group} rows={rows} currency={currency} />
        <CategorySelect {...props} className="ml-7 basis-full sm:ml-0 sm:w-44 sm:basis-auto" />
      </div>
      <div className="pl-7">
        <Details {...props} />
      </div>
    </li>
  );
}

/** Los movimientos de un grupo, uno por uno, para dejar fuera alguno suelto */
function Details({ group, rows, decisions, currency, onChange }: GroupProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const formatMoney = useFormatMoney();
  // Al volver a marcarlo recupera lo que se decidió para el resto del grupo
  const restored =
    group.indexes.map((i) => decisions[i].action).find((a) => a !== "skip") ?? "save";
  if (group.indexes.length === 1) {
    const { date, description } = rows[group.indexes[0]];
    return (
      <p className="mt-1 text-xs break-words text-zinc-500">
        {shortDate(date)} · {description}
      </p>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`mt-1 text-sm ${linkButton}`}
      >
        {open ? "Ocultar" : `Ver ${countMovements(group.indexes.length)}`}
      </button>
      {open && (
        <ul id={id} className="mt-1 space-y-1.5">
          {group.indexes.map((i) => (
            <li key={i}>
              <label className="flex items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={decisions[i].action !== "skip"}
                  onChange={(e) => onChange([i], { action: e.target.checked ? restored : "skip" })}
                  className="mt-0.5 size-4 shrink-0 accent-emerald-600"
                />
                <span className="min-w-0 flex-1 break-words">
                  {rows[i].description}
                  <span className="block text-xs text-zinc-500">{shortDate(rows[i].date)}</span>
                </span>
                <Amount kind={rows[i].kind} text={formatMoney(rows[i].amount, currency)} />
              </label>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A partir de cuántos comercios sin categoría se ofrece ponerlos todos juntos */
const BULK_FROM = 3;

/** Una categoría para todos los que todavía no tienen: alguien nuevo puede tener decenas */
function BulkCategory({
  groups,
  decisions,
  categories,
  onChange,
}: Pick<GroupProps, "decisions" | "categories" | "onChange"> & { groups: Group[] }) {
  return (["expense", "income"] as const).map((kind) => {
    const missing = groups
      .filter((g) => g.kind === kind)
      .map((g) =>
        g.indexes.filter((i) => decisions[i].action === "save" && decisions[i].categoryId === null),
      )
      .filter((indexes) => indexes.length > 0);
    if (missing.length < BULK_FROM) return null;
    return (
      <label key={kind} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        {kind === "expense" ? "Gastos sin categoría: ponerlos todos en" : "Ingresos sin categoría: ponerlos todos en"}
        <select
          value=""
          onChange={(e) => onChange(missing.flat(), { categoryId: Number(e.target.value) })}
          className={`${selectClass} ${selectBorder(false)}`}
        >
          <option value="" disabled>
            Elegir
          </option>
          {categories
            .filter((c) => c.kind === kind)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
      </label>
    );
  });
}
