"use client";

import { useCallback } from "react";
import {
  Category,
  InstallmentPlanInput,
  Transaction,
  TransactionInput,
  api,
  isUnauthorized,
} from "@/lib/api";
import { useAccounts } from "@/lib/accounts";
import { budgetPercent, crossedLevel } from "@/lib/budget";
import { currentMonth, formatMonth } from "@/lib/dates";
import { splitInstallments } from "@/lib/installments";
import { useFormatMoney, useUser } from "@/lib/user-context";
import { VIEWS, View } from "@/lib/views";
import { useToast } from "./Feedback";
import Modal from "./Modal";
import TransactionForm from "./TransactionForm";
import { FormSkeleton } from "./Skeleton";

type Props = {
  view: View;
  /** Categorías de ese tipo, ya filtradas */
  categories: Category[];
  /** El movimiento a editar, o `null` para crear uno nuevo */
  editing: Transaction | null;
  onClose: () => void;
  /** Se llama tras crear o guardar el movimiento, antes de cerrar */
  onSaved: () => void;
  onUnauthorized: () => void;
};

/** Diálogo para crear o editar un gasto o un ingreso. Si un gasto guardado hace cruzar el
 * 80% o el 100% del presupuesto de su categoría, avisa con un segundo aviso flotante. */
export default function TransactionModal({
  view,
  categories,
  editing,
  onClose,
  onSaved,
  onUnauthorized,
}: Props) {
  const config = VIEWS[view];
  const resource = api[view];
  const accounts = useAccounts();
  const toast = useToast();
  const formatMoney = useFormatMoney();
  const { user } = useUser();
  const noun = config.noun.charAt(0).toUpperCase() + config.noun.slice(1);
  // Solo al crear: al editar la categoría ya está elegida. useCallback para que el efecto
  // del formulario que la usa no se reinicie en cada render
  const suggestCategory = useCallback(
    (description: string) => resource.suggestCategory(description),
    [resource],
  );

  async function save(data: TransactionInput) {
    const saved = await run(
      () => (editing ? resource.update(editing.id, data) : resource.create(data)),
      editing ? `${noun} guardado` : `${noun} agregado`,
    );
    if (!saved) return;
    // Cuánto sumó este guardado a la categoría y mes del gasto: al editar sin cambiar ni
    // categoría ni mes, solo la diferencia (bajar un monto nunca avisa)
    const sameBucket =
      editing != null &&
      editing.category_id === saved.category_id &&
      editing.date.slice(0, 7) === saved.date.slice(0, 7);
    // En la moneda principal, que es en la que están los presupuestos
    const delta = Number(saved.base_amount) - (sameBucket ? Number(editing.base_amount) : 0);
    await warnBudget(saved.category_id, saved.date, delta);
  }

  async function saveInstallments(data: InstallmentPlanInput) {
    const saved = await run(() => api.installments.create(data), "Compra en cuotas agregada");
    // Solo la 1.ª cuota cae en el mes de la compra (las demás no existen todavía). En una
    // cuenta en otra moneda no se avisa: el monto de la cuota no está en la principal
    const first = splitInstallments(data.total_amount, data.installments)?.[0];
    if (saved && first && saved.currency === user.currency) {
      await warnBudget(data.category_id, data.first_date, Number(first));
    }
  }

  async function run<T>(action: () => Promise<T>, done: string): Promise<T | undefined> {
    let result: T;
    try {
      result = await action();
    } catch (err) {
      // El formulario ya muestra el error de validación; solo se gestiona la sesión caducada
      if (!isUnauthorized(err)) throw err;
      onUnauthorized();
      return;
    }
    onSaved();
    onClose();
    toast({ message: done });
    return result;
  }

  /**
   * Avisa si sumar `delta` al gasto de la categoría en el mes de `date` cruzó el 80% o el
   * 100% de su presupuesto. Pide el resumen de ese mes (lo gastado ya incluye lo guardado);
   * es un aviso de más, así que si el pedido falla no se muestra nada.
   */
  async function warnBudget(categoryId: number, date: string, delta: number) {
    if (view !== "expenses" || !(delta > 0)) return;
    const category = categories.find((c) => c.id === categoryId);
    if (category?.budget == null) return;
    const month = date.slice(0, 7);
    let spent: number;
    try {
      const summary = await api.summary(month);
      spent = Number(summary.by_category.find((r) => r.category_id === categoryId)?.total ?? 0);
    } catch {
      return;
    }
    const budget = Number(category.budget);
    const level = crossedLevel(spent - delta, spent, budget);
    if (!level) return;
    const when =
      month === currentMonth()
        ? ""
        : ` en ${formatMonth(month, { withYear: month.slice(0, 4) !== currentMonth().slice(0, 4) })}`;
    const over = spent - budget;
    const message =
      level === "warning"
        ? `Ya usaste el ${budgetPercent(spent, budget)}% del presupuesto de ${category.name}${when}: quedan ${formatMoney(budget - spent)}`
        : over > 0.005
          ? `Te pasaste del presupuesto de ${category.name}${when} por ${formatMoney(over)}`
          : `Llegaste al tope del presupuesto de ${category.name}${when}`;
    toast({ message, tone: level === "reached" ? "error" : "default", duration: 8000 });
  }

  return (
    <Modal title={editing ? config.editTitle : config.newTitle} onClose={onClose}>
      {accounts === null ? (
        <FormSkeleton fields={5} />
      ) : (
        <TransactionForm
          noun={config.noun}
          categories={categories}
          accounts={accounts}
          editing={editing}
          onSubmit={save}
          suggestCategory={editing ? undefined : suggestCategory}
          // Las compras en cuotas son solo gastos, y se crean (no se editan) desde acá
          onSubmitInstallments={view === "expenses" && !editing ? saveInstallments : undefined}
          onCancel={onClose}
        />
      )}
    </Modal>
  );
}
