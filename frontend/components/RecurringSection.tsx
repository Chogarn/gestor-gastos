"use client";

import { useEffect, useState } from "react";
import { Category, RecurringTransaction, api, isUnauthorized } from "@/lib/api";
import { parseLocalDate } from "@/lib/dates";
import { describeEnd, describeSchedule, toRecurringInput } from "@/lib/recurrence";
import { useFormatMoney } from "@/lib/user-context";
import { View, VIEWS } from "@/lib/views";
import RecurringModal from "./RecurringModal";
import { useConfirm, useToast } from "./Feedback";
import EmptyState from "./EmptyState";
import { RepeatIcon } from "./icons";
import CategoryLabel from "./CategoryLabel";

const primaryButton =
  "rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700";

type Props = { view: View; onUnauthorized: () => void };

/**
 * Gastos o ingresos recurrentes de un tipo: la lista de plantillas (con pausar/reanudar,
 * editar y borrar) y el botón para crear una nueva. Es la sección "Recurrentes" dentro de
 * la pestaña Presupuestos de `TransactionsSection` (en gastos, debajo de `BudgetsCard`; en
 * ingresos, sola) — un mismo componente con distinto `view` para cada una.
 */
export default function RecurringSection({ view, onUnauthorized }: Props) {
  const confirm = useConfirm();
  const toast = useToast();
  const config = VIEWS[view];
  const formatMoney = useFormatMoney();

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<RecurringTransaction[]>([]);
  const [editing, setEditing] = useState<RecurringTransaction | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.categories(), api.recurring.list(config.kind)])
      .then(([cats, list]) => {
        if (cancelled) return;
        setCategories(cats.filter((c) => c.kind === config.kind));
        setItems(list);
        setError("");
      })
      .catch((err) => {
        if (cancelled) return;
        if (isUnauthorized(err)) onUnauthorized();
        else setError("No se pudo conectar con el servidor. ¿Está el backend en marcha?");
      });
    return () => {
      cancelled = true;
    };
  }, [config.kind, version, onUnauthorized]);

  async function toggleActive(item: RecurringTransaction) {
    try {
      // Todos los datos (frecuencia, fin, cuenta...): si falta alguno, el backend usaría su
      // valor por defecto y pausar cambiaría la plantilla.
      await api.recurring.update(item.id, { ...toRecurringInput(item), active: !item.active });
    } catch (err) {
      if (isUnauthorized(err)) return onUnauthorized();
      setError("No se pudo actualizar");
      return;
    }
    reload();
  }

  async function remove(item: RecurringTransaction) {
    const ok = await confirm({
      title: `¿Borrar "${item.description}"?`,
      message: "Los movimientos que ya generó no se borran.",
    });
    if (!ok) return;
    try {
      await api.recurring.remove(item.id);
    } catch (err) {
      if (isUnauthorized(err)) return onUnauthorized();
      setError("No se pudo borrar");
      return;
    }
    if (editing?.id === item.id) setEditing(null);
    reload();
    toast({ message: `"${item.description}" borrado` });
  }

  return (
    <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <button onClick={() => setAddOpen(true)} className={primaryButton}>
          + {config.newTitle} recurrente
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<RepeatIcon />}
          title={`Todavía no hay ${config.listTitle.toLowerCase()} recurrentes`}
          description="Lo que se repite (alquiler, sueldo, suscripciones) se carga solo cada semana, mes o año."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
              <tr>
                <th className="py-2 pr-4 font-medium">Descripción</th>
                <th className="py-2 pr-4 font-medium">Categoría</th>
                <th className="py-2 pr-4 font-medium">Cuándo</th>
                <th className="py-2 pr-4 font-medium">Próxima</th>
                <th className="py-2 pr-4 text-right font-medium">Monto</th>
                <th className="py-2 pr-4 font-medium">Estado</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-zinc-100 dark:border-zinc-900">
                  <td className="py-2 pr-4">{item.description}</td>
                  <td className="py-2 pr-4">
                    <CategoryLabel name={item.category} icon={item.category_icon} />
                  </td>
                  {/* min-w: en el celular la tabla se desplaza de costado en vez de apretar
                      esta columna, que es la de texto más largo */}
                  <td className="min-w-40 py-2 pr-4">
                    {describeSchedule(item)}
                    {describeEnd(item) && (
                      <span className="block text-xs text-zinc-500">{describeEnd(item)}</span>
                    )}
                  </td>
                  <td className="py-2 pr-4 whitespace-nowrap tabular-nums">
                    {item.next_date ? parseLocalDate(item.next_date).toLocaleDateString("es") : "—"}
                  </td>
                  <td
                    className={`py-2 pr-4 text-right font-medium tabular-nums ${config.amountClass}`}
                  >
                    {formatMoney(item.amount, item.currency)}
                  </td>
                  <td className="py-2 pr-4">
                    {item.finished ? (
                      <span className="text-zinc-500">Terminada</span>
                    ) : item.active ? (
                      "Activa"
                    ) : (
                      <span className="text-zinc-500">Pausada</span>
                    )}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">
                    {/* Una terminada no tiene nada que pausar: se extiende editando su fin */}
                    {!item.finished && (
                      <button
                        onClick={() => toggleActive(item)}
                        className="mr-3 text-zinc-600 hover:underline dark:text-zinc-400"
                      >
                        {item.active ? "Pausar" : "Reanudar"}
                      </button>
                    )}
                    <button
                      onClick={() => setEditing(item)}
                      className="mr-3 text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      Editar
                    </button>
                    <button onClick={() => remove(item)} className="text-red-600 hover:underline">
                      Borrar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(addOpen || editing) && (
        <RecurringModal
          view={view}
          categories={categories}
          editing={editing}
          onClose={() => {
            setAddOpen(false);
            setEditing(null);
          }}
          onSaved={reload}
          onUnauthorized={onUnauthorized}
        />
      )}
    </section>
  );
}
