"use client";

import { useEffect, useState } from "react";
import { Category, InstallmentPlan, api, isUnauthorized } from "@/lib/api";
import { parseLocalDate } from "@/lib/dates";
import { useFormatMoney } from "@/lib/user-context";
import { CardIcon, PencilIcon, TrashIcon } from "./icons";
import InstallmentModal from "./InstallmentModal";
import { ListSkeleton } from "./Skeleton";
import { useConfirm, useToast } from "./Feedback";
import EmptyState from "./EmptyState";
import CategoryLabel from "./CategoryLabel";

const primaryButton =
  "rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700";

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric" }).format(
    parseLocalDate(iso),
  );

type Props = {
  /** Categorías de gasto (las de la página) */
  categories: Category[];
  /** Tras crear, editar o borrar: las cuotas son gastos, así que cambian el resumen */
  onChanged: () => void;
  onUnauthorized: () => void;
};

/**
 * Compras en cuotas: cuánto falta pagar en total y, por compra, cuántas cuotas van, el monto
 * de cada una y la próxima. Es la sección "Cuotas" de la pestaña Presupuestos de gastos
 * (como `RecurringSection`, trae sus propios datos al montarse).
 */
export default function InstallmentSection({ categories, onChanged, onUnauthorized }: Props) {
  const confirm = useConfirm();
  const toast = useToast();
  const formatMoney = useFormatMoney();
  const [plans, setPlans] = useState<InstallmentPlan[] | null>(null);
  const [editing, setEditing] = useState<InstallmentPlan | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.installments
      .list()
      .then((list) => {
        if (cancelled) return;
        setPlans(list);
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
  }, [version, onUnauthorized]);

  function changed() {
    setVersion((v) => v + 1);
    onChanged();
  }

  async function remove(plan: InstallmentPlan) {
    const loaded =
      plan.generated > 0
        ? ` y sus ${plan.generated} ${plan.generated === 1 ? "cuota ya cargada" : "cuotas ya cargadas"}`
        : "";
    if (!(await confirm({ title: `¿Borrar la compra "${plan.description}"${loaded}?` }))) return;
    try {
      await api.installments.remove(plan.id);
    } catch (err) {
      if (isUnauthorized(err)) return onUnauthorized();
      setError("No se pudo borrar");
      return;
    }
    changed();
    toast({ message: "Compra en cuotas borrada" });
  }

  // Lo que falta, por moneda (no se convierte: cada cuota se pasa a la principal recién con
  // la cotización del día en que se carga)
  const pendingByCurrency = new Map<string, number>();
  for (const p of plans ?? []) {
    pendingByCurrency.set(p.currency, (pendingByCurrency.get(p.currency) ?? 0) + Number(p.pending_amount));
  }
  const pending = [...pendingByCurrency].filter(([, amount]) => amount > 0);

  return (
    <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-zinc-500">
          {pending.length > 0 && (
            <>
              Falta pagar{" "}
              <span className="font-medium text-zinc-900 tabular-nums dark:text-zinc-100">
                {pending.map(([currency, amount]) => formatMoney(amount, currency)).join(" + ")}
              </span>{" "}
              en cuotas
            </>
          )}
        </p>
        <button onClick={() => setAddOpen(true)} className={primaryButton}>
          + Compra en cuotas
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {plans === null ? (
        !error && <ListSkeleton />
      ) : plans.length === 0 ? (
        <EmptyState
          icon={<CardIcon />}
          title="Todavía no hay compras en cuotas"
          description={
            <>
              También puedes cargarlas desde &quot;+ Nuevo gasto&quot;, con la opción &quot;Pagar en
              cuotas&quot;.
            </>
          }
        />
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {plans.map((plan) => {
            const done = plan.pending === 0;
            return (
              <li key={plan.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{plan.description}</p>
                  <p className="text-xs text-zinc-500">
                    <CategoryLabel name={plan.category} icon={plan.category_icon} /> · {plan.account} · {formatMoney(plan.total_amount, plan.currency)} en{" "}
                    {plan.installments} cuotas de {formatMoney(plan.installment_amount, plan.currency)}
                  </p>
                  <div
                    role="progressbar"
                    aria-label={`Cuotas cargadas de ${plan.description}`}
                    aria-valuemin={0}
                    aria-valuemax={plan.installments}
                    aria-valuenow={plan.generated}
                    className="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
                  >
                    <div
                      className={`h-full rounded-full motion-safe:animate-grow motion-safe:transition-[width] motion-safe:duration-500 ${done ? "bg-emerald-500" : "bg-rose-500"}`}
                      style={{ width: `${(plan.generated / plan.installments) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    {done ? (
                      <>Pagada: {plan.installments} de {plan.installments} cuotas</>
                    ) : (
                      <>
                        {plan.generated} de {plan.installments} cuotas · faltan{" "}
                        {formatMoney(plan.pending_amount, plan.currency)}
                        {plan.next_date && <> · próxima el {formatDate(plan.next_date)}</>}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => setEditing(plan)}
                    aria-label={`Editar ${plan.description}`}
                    className="rounded-md p-1.5 text-emerald-700 hover:bg-zinc-100 dark:text-emerald-400 dark:hover:bg-zinc-900"
                  >
                    <PencilIcon />
                  </button>
                  <button
                    onClick={() => remove(plan)}
                    aria-label={`Borrar ${plan.description}`}
                    className="rounded-md p-1.5 text-red-600 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {(addOpen || editing) && (
        <InstallmentModal
          categories={categories}
          editing={editing}
          onClose={() => {
            setAddOpen(false);
            setEditing(null);
          }}
          onSaved={changed}
          onUnauthorized={onUnauthorized}
        />
      )}
    </section>
  );
}
