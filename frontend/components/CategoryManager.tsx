"use client";

import { useState } from "react";
import { ApiError, Category, Kind, api, isUnauthorized } from "@/lib/api";
import { useConfirm, useToast } from "./Feedback";
import CategoryLabel from "./CategoryLabel";
import EmojiPicker from "./EmojiPicker";

type Props = {
  kind: Kind;
  /** Categorías de este tipo */
  categories: Category[];
  /** Se llama tras crear, renombrar o borrar una categoría, para volver a cargar los datos */
  onChange: () => void;
  /** Se llama con el id de la categoría borrada (para limpiar filtros que la usaran) */
  onDeleted: (categoryId: number) => void;
  onUnauthorized: () => void;
};

const inputClass =
  "min-w-0 flex-1 rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

/**
 * Categorías de un tipo (gastos o ingresos): ver, crear, renombrar y borrar. Sin envoltorio propio
 * (ni título): quien lo use aporta el contenedor, hoy `CategoryModal`.
 */
export default function CategoryManager({
  kind,
  categories,
  onChange,
  onDeleted,
  onUnauthorized,
}: Props) {
  const confirm = useConfirm();
  const toast = useToast();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Categoría que se está editando (una a la vez): nombre e ícono en borrador.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [draftIcon, setDraftIcon] = useState<string | null>(null);

  function report(err: unknown, fallback: string) {
    if (isUnauthorized(err)) return onUnauthorized();
    setError(err instanceof ApiError ? err.message : fallback);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setError("");
    try {
      await api.createCategory(trimmed, kind, icon);
      setName("");
      setIcon(null);
      onChange();
    } catch (err) {
      report(err, "No se pudo crear");
    }
  }

  function startRename(category: Category) {
    setError("");
    setDraft(category.name);
    setDraftIcon(category.icon);
    setEditingId(category.id);
  }

  async function saveRename(e: React.FormEvent, category: Category) {
    e.preventDefault();
    const trimmed = draft.trim();
    // Sin nombre, o sin cambios: se cierra la edición sin llamar a la API.
    const fields = {
      ...(trimmed && trimmed !== category.name ? { name: trimmed } : {}),
      ...(draftIcon !== category.icon ? { icon: draftIcon } : {}),
    };
    if (!trimmed || Object.keys(fields).length === 0) return setEditingId(null);
    setError("");
    try {
      await api.updateCategory(category.id, fields);
      setEditingId(null);
      // Recarga todo: movimientos, resumen y presupuestos muestran el nombre de la categoría.
      onChange();
    } catch (err) {
      report(err, "No se pudo guardar");
    }
  }

  async function remove(category: Category) {
    if (!(await confirm({ title: `¿Borrar la categoría "${category.name}"?` }))) return;
    setError("");
    try {
      await api.deleteCategory(category.id);
      onDeleted(category.id);
      onChange();
      toast({ message: `Categoría "${category.name}" borrada` });
    } catch (err) {
      report(err, "No se pudo borrar");
    }
  }

  return (
    <div>
      {categories.length === 0 && (
        <p className="mb-4 text-sm text-zinc-500">Todavía no hay categorías.</p>
      )}
      <ul className="mb-4 flex flex-wrap gap-2">
        {categories.map((c) =>
          editingId === c.id ? (
            <li key={c.id}>
              <form
                onSubmit={(e) => saveRename(e, c)}
                className="flex items-center gap-1 rounded-full bg-zinc-100 py-0.5 pr-2 pl-1 text-sm dark:bg-zinc-900"
              >
                <EmojiPicker
                  value={draftIcon}
                  onChange={setDraftIcon}
                  label={`Ícono de ${c.name}`}
                  size="sm"
                />
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
                  maxLength={50}
                  autoFocus
                  aria-label={`Nuevo nombre para ${c.name}`}
                  className="w-36 rounded-full border border-zinc-300 bg-white px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-950"
                />
                <button
                  type="submit"
                  aria-label="Guardar cambios"
                  className="px-1 text-zinc-500 hover:text-emerald-600"
                >
                  ✓
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  aria-label="Cancelar"
                  className="px-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  ×
                </button>
              </form>
            </li>
          ) : (
            <li
              key={c.id}
              className="flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1 text-sm dark:bg-zinc-900"
            >
              <span>
                <CategoryLabel name={c.name} icon={c.icon} />
              </span>
              <button
                onClick={() => startRename(c)}
                aria-label={`Editar categoría ${c.name}`}
                title="Editar nombre e ícono"
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                ✎
              </button>
              <button
                onClick={() => remove(c)}
                aria-label={`Borrar categoría ${c.name}`}
                title="Borrar"
                className="text-zinc-400 hover:text-red-600"
              >
                ×
              </button>
            </li>
          ),
        )}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <EmojiPicker value={icon} onChange={setIcon} label="Ícono de la nueva categoría" />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nueva categoría"
          maxLength={50}
          aria-label="Nombre de la nueva categoría"
          className={inputClass}
        />
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
        >
          Añadir
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
