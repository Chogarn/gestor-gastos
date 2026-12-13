"use client";

import {
  Category,
  InstallmentPlanInput,
  Transaction,
  TransactionInput,
  api,
  isUnauthorized,
} from "@/lib/api";
import { useAccounts } from "@/lib/accounts";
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

/** Diálogo para crear o editar un gasto o un ingreso. */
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
  const noun = config.noun.charAt(0).toUpperCase() + config.noun.slice(1);

  async function save(data: TransactionInput) {
    await run(
      () => (editing ? resource.update(editing.id, data) : resource.create(data)),
      editing ? `${noun} guardado` : `${noun} agregado`,
    );
  }

  async function saveInstallments(data: InstallmentPlanInput) {
    await run(() => api.installments.create(data), "Compra en cuotas agregada");
  }

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
    } catch (err) {
      // El formulario ya muestra el error de validación; solo se gestiona la sesión caducada
      if (!isUnauthorized(err)) throw err;
      onUnauthorized();
      return;
    }
    onSaved();
    onClose();
    toast({ message: done });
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
          // Las compras en cuotas son solo gastos, y se crean (no se editan) desde acá
          onSubmitInstallments={view === "expenses" && !editing ? saveInstallments : undefined}
          onCancel={onClose}
        />
      )}
    </Modal>
  );
}
