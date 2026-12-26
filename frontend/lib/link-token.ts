/** Token del enlace del correo (`/verify-email#token=…`). Va tras "#" para que el navegador
 * no lo mande al servidor (ver `backend/app/verification.py`). Leerlo solo al usarlo: en el
 * renderizado del servidor no existe. */
export function linkToken(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}
