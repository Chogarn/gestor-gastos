"use client";

import { Transaction } from "@/lib/api";
import { useFormatMoney, useUser } from "@/lib/user-context";

type Props = {
  transaction: Pick<Transaction, "amount" | "currency" | "base_amount">;
  className?: string;
};

/**
 * Monto de un movimiento en las listas: en la moneda de su cuenta y, si no es la principal,
 * debajo y más chico su equivalente ("≈ 9,00 €"), que es lo que suma en los totales.
 */
export default function TransactionAmount({ transaction: t, className = "" }: Props) {
  const formatMoney = useFormatMoney();
  const { user } = useUser();
  const foreign = t.currency !== user.currency;
  return (
    <span className={`text-right tabular-nums ${className}`}>
      {formatMoney(t.amount, t.currency)}
      {foreign && (
        <span className="block text-xs font-normal text-zinc-500 dark:text-zinc-400">
          ≈ {formatMoney(t.base_amount)}
        </span>
      )}
    </span>
  );
}
