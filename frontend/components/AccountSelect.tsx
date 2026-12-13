import { Account } from "@/lib/api";

type Props = {
  accounts: Account[];
  /** Cuenta del movimiento que se edita; si es nuevo, se preselecciona la primera */
  defaultAccountId?: number;
  className?: string;
  /** Para los formularios que dependen de la cuenta elegida (su moneda) */
  onChange?: (accountId: number) => void;
};

/**
 * Campo `account_id` de los formularios de movimientos y recurrentes. Con una sola cuenta
 * (lo normal hasta que se crea otra) no se muestra: es un campo oculto con su id, para no
 * agregar una pregunta sin opciones. Al editar se manda siempre el id que ya tenía, así
 * guardar nunca lo cambia de cuenta sin querer (sin `account_id`, el backend usaría la
 * cuenta por defecto).
 */
export default function AccountSelect({ accounts, defaultAccountId, className, onChange }: Props) {
  const selected = defaultAccountId ?? accounts[0]?.id;
  // La moneda solo se muestra si no son todas iguales
  const mixed = accounts.some((a) => a.currency !== accounts[0]?.currency);
  if (accounts.length <= 1) {
    return <input type="hidden" name="account_id" value={selected ?? ""} />;
  }
  return (
    <select
      name="account_id"
      aria-label="Cuenta"
      defaultValue={selected}
      onChange={(e) => onChange?.(Number(e.target.value))}
      className={className}
    >
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {mixed ? `${a.name} (${a.currency})` : a.name}
        </option>
      ))}
    </select>
  );
}
