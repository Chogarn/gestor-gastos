export const MIN_INSTALLMENTS = 2;
export const MAX_INSTALLMENTS = 72;

/**
 * Monto de cada cuota, con el mismo redondeo que el backend (`installment_amounts` en
 * backend/app/installments.py): todas iguales redondeadas hacia abajo al centavo, y la
 * diferencia en la primera. Devuelve `[primera, resto]` en strings con 2 decimales, o
 * `null` si los datos todavía no son válidos (para no mostrar un adelanto sin sentido).
 */
export function splitInstallments(total: string, count: number): [string, string] | null {
  const cents = Math.round(Number(total) * 100);
  if (!Number.isFinite(cents) || cents <= 0) return null;
  if (!Number.isInteger(count) || count < MIN_INSTALLMENTS || count > MAX_INSTALLMENTS) return null;
  if (cents < count) return null;
  const base = Math.floor(cents / count);
  const first = cents - base * (count - 1);
  return [(first / 100).toFixed(2), (base / 100).toFixed(2)];
}
