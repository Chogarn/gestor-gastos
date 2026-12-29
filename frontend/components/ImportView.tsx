"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Account,
  ApiError,
  Category,
  ImportColumns,
  ImportItem,
  ImportPreview,
  ImportResult,
  Kind,
  api,
  isUnauthorized,
} from "@/lib/api";
import { countMovements } from "@/lib/import-review";
import { card } from "@/lib/styles";
import ImportColumnsForm from "./ImportColumnsForm";
import ImportReview from "./ImportReview";
import { FormSkeleton } from "./Skeleton";

const primaryButton =
  "rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50";
const linkButton = "text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400";

/**
 * Importar el resumen de un banco: elegir archivo y cuenta → (si no se reconocen, decir qué es
 * cada columna) → revisar → guardar, con la opción de deshacer. Nada se guarda hasta confirmar,
 * y el archivo se vuelve a mandar si se corrige cómo leerlo: el servidor no lo conserva.
 */
export default function ImportView() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accountId, setAccountId] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  // Cada lectura del archivo empieza una revisión nueva (es la `key` de `ImportReview`)
  const [reading, setReading] = useState(0);
  const [choosingColumns, setChoosingColumns] = useState(false);
  const [created, setCreated] = useState<ImportResult | null>(null);
  const [undone, setUndone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.accounts.list(), api.categories()])
      .then(([accs, cats]) => {
        if (cancelled) return;
        setAccounts(accs);
        setCategories(cats);
        setAccountId(accs[0]?.id ?? 0);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isUnauthorized(err)) router.replace("/login");
        else setError("No se pudo conectar con el servidor. ¿Está el backend en marcha?");
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  /** Corre un pedido mostrando su error; devuelve si salió bien */
  async function run(task: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      await task();
      // Cambió la pantalla: arriba de todo y con el foco en el título nuevo
      headingRef.current?.focus();
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (isUnauthorized(err)) router.replace("/login");
      else setError(err instanceof ApiError && err.status < 500 ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const read = (choices: { columns?: ImportColumns; positive?: Kind } = {}) =>
    run(async () => {
      if (!file) throw new ApiError("Elige un archivo", 400);
      const result = await api.imports.preview(file, accountId, choices);
      setPreview(result);
      setReading((n) => n + 1);
      setChoosingColumns(result.rows === null);
    }, "No se pudo leer el archivo. Prueba de nuevo.");

  const save = (items: ImportItem[]) =>
    run(
      async () => setCreated(await api.imports.save(accountId, items)),
      "No se pudo importar. No se guardó ningún movimiento.",
    );

  const undo = () =>
    run(async () => {
      if (created) await api.imports.undo(created);
      setUndone(true);
    }, "No se pudo deshacer. Prueba de nuevo.");

  function restart() {
    setFile(null);
    setPreview(null);
    setCreated(null);
    setUndone(false);
    setError("");
  }

  const account = accounts?.find((a) => a.id === accountId);
  const title = undone
    ? "Importación deshecha"
    : created
      ? "Resumen importado"
      : !preview
        ? "Importar resumen"
        : choosingColumns
          ? "¿Qué es cada columna?"
          : "Revisar resumen";

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 pt-6 pb-10 sm:px-6">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          {title}
        </h1>
        {preview && !created && file && (
          <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">
            {file.name} · {account?.name}{" "}
            <button type="button" onClick={restart} className={`${linkButton} ml-1`}>
              Cambiar
            </button>
          </p>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {error}
        </p>
      )}

      {created ? (
        <section className={`${card} space-y-4`}>
          <p className="text-sm">
            {undone
              ? "Se quitaron los movimientos que había agregado. Todo quedó como antes."
              : `Se agregaron ${summary(created)}.`}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href="/expenses?tab=movimientos" className={primaryButton}>
              Ver movimientos
            </Link>
            <button type="button" onClick={restart} className={linkButton}>
              Importar otro
            </button>
            {!undone && (
              <button
                type="button"
                onClick={undo}
                disabled={busy}
                className="text-sm font-medium text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
              >
                Deshacer importación
              </button>
            )}
          </div>
        </section>
      ) : !accounts ? (
        !error && (
          <section className={card}>
            <FormSkeleton fields={2} />
          </section>
        )
      ) : !preview ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            read();
          }}
          className={`${card} space-y-4`}
        >
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Descarga los movimientos desde la web de tu banco en CSV o Excel y súbelos aquí. Antes
            de guardar nada, los revisas.
          </p>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Archivo (CSV o .xlsx, hasta 1 MB)</span>
            <input
              type="file"
              required
              accept=".csv,.txt,.tsv,.xlsx,.xls,.pdf,text/csv"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full rounded-md border border-dashed border-zinc-300 p-3 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:font-medium file:text-emerald-700 dark:border-zinc-700 dark:file:bg-emerald-950 dark:file:text-emerald-300"
            />
          </label>
          {accounts.length > 1 && (
            <label className="block space-y-1.5 text-sm font-medium">
              <span>¿De qué cuenta es?</span>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                className="block w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm font-normal dark:border-zinc-700"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            El archivo no se guarda: solo quedan los movimientos que confirmes.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? "Leyendo…" : "Continuar"}
            </button>
            <Link href="/expenses?tab=movimientos" className={linkButton}>
              Cancelar
            </Link>
          </div>
        </form>
      ) : choosingColumns || !preview.rows ? (
        <ImportColumnsForm
          key={reading}
          sample={preview.sample}
          columns={preview.columns}
          busy={busy}
          onSubmit={(columns) => read({ columns })}
          onCancel={preview.rows ? () => setChoosingColumns(false) : undefined}
        />
      ) : (
        <ImportReview
          key={reading}
          preview={preview}
          rows={preview.rows}
          categories={categories}
          account={account!}
          others={accounts.filter((a) => a.id !== accountId)}
          busy={busy}
          onChooseColumns={() => setChoosingColumns(true)}
          onInvert={() =>
            read({
              columns: preview.columns ?? undefined,
              positive: preview.positive === "income" ? "expense" : "income",
            })
          }
          onSave={save}
        />
      )}
    </main>
  );
}

/** "20 gastos, 1 ingreso y 1 transferencia" */
function summary({ expense, income, transfer }: ImportResult) {
  const parts = [
    [expense.length, "gasto"] as const,
    [income.length, "ingreso"] as const,
    [transfer.length, "transferencia"] as const,
  ]
    .filter(([n]) => n > 0)
    .map(([n, noun]) => `${n} ${noun}${n === 1 ? "" : "s"}`);
  return parts.length
    ? new Intl.ListFormat("es", { type: "conjunction" }).format(parts)
    : countMovements(0);
}
