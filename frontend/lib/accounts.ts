import { useEffect, useState } from "react";
import { Account, AccountKind, api } from "./api";

/** Tipos de cuenta en el orden en que se ofrecen; debe coincidir con `ACCOUNT_KINDS` en
 * backend/app/models.py. Solo cambian la etiqueta/ícono, no cómo se calcula el saldo. */
export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  cash: "Efectivo",
  bank: "Banco",
  card: "Tarjeta",
  wallet: "Billetera virtual",
  other: "Otra",
};

export const ACCOUNT_KINDS = Object.keys(ACCOUNT_KIND_LABELS) as AccountKind[];

/**
 * Cuentas del usuario, pedidas al montar. Lo usan los formularios de alta/edición (que solo
 * se montan al abrir su ventana), para no tener que pasarlas desde cada página que puede
 * abrirlos (resumen, gastos, ingresos, recurrentes). `null` mientras carga. Si falla, queda
 * en `[]`: el formulario oculta el selector y el backend usa la cuenta por defecto.
 */
export function useAccounts(): Account[] | null {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.accounts
      .list()
      .then((list) => !cancelled && setAccounts(list))
      .catch(() => !cancelled && setAccounts([]));
    return () => {
      cancelled = true;
    };
  }, []);
  return accounts;
}
