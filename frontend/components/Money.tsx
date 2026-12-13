"use client";

import { useUser } from "@/lib/user-context";

type Props = {
  value: string | number;
  /** Por defecto, la moneda principal del usuario */
  currency?: string;
  className?: string;
};

/**
 * Importe con jerarquía para las cifras grandes (balance, saldos): la parte entera a tamaño
 * completo y los decimales y la moneda más chicos y atenuados — **1.280**,65 US$ — para
 * leer de un vistazo cuánto es. Mismo formato que `formatMoney` (de ahí salen las partes),
 * así que se ve igual que el resto de los importes salvo por el tamaño. Usa la moneda del
 * perfil (o `currency`), como `useFormatMoney`: solo va dentro de las páginas con sesión.
 */
export default function Money({ value, currency: override, className = "" }: Props) {
  const { user } = useUser();
  const currency = override ?? user.currency;
  const parts = new Intl.NumberFormat("es", {
    style: "currency",
    currency,
    useGrouping: "always",
  }).formatToParts(Number(value));

  // Todo lo que va desde la coma decimal en adelante (decimales, espacio, "US$"). En "es"
  // la moneda va al final; si fuese al principio, también queda chica, que está bien.
  const decimalAt = parts.findIndex((p) => p.type === "decimal");
  const isMajor = (p: Intl.NumberFormatPart, i: number) =>
    (decimalAt === -1 || i < decimalAt) && p.type !== "currency" && p.type !== "literal";

  return (
    <span className={`tabular-nums ${className}`}>
      {parts.map((p, i) =>
        isMajor(p, i) ? (
          <span key={i}>{p.value}</span>
        ) : (
          <span key={i} className="text-[0.6em] font-medium opacity-75">
            {p.value}
          </span>
        ),
      )}
    </span>
  );
}
