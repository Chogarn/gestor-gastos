// `toISOString()` usa UTC: pasadas las 21:00 en UTC-3 ya devolvería el día siguiente.
// Estas funciones usan la fecha local del usuario.
const pad = (n: number) => String(n).padStart(2, "0");

/** Fecha de hoy en formato YYYY-MM-DD (hora local) */
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Mes actual en formato YYYY-MM (hora local) */
export const currentMonth = () => todayISO().slice(0, 7);

/** Suma (o resta, con `n` negativo) meses a un "YYYY-MM" */
export const addMonths = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

/** "YYYY-MM" -> "diciembre de 2026" (o "diciembre" con `withYear: false`). Se formatea con
 * Intl en español en vez de depender del `<input type="month">` nativo, que muestra el
 * mes en el idioma del sistema operativo ("December 2026"). */
export const formatMonth = (month: string, { withYear = true } = {}) => {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("es", withYear ? { month: "long", year: "numeric" } : { month: "long" }).format(
    new Date(y, m - 1, 1),
  );
};

/** "YYYY-MM-DD" -> Date en hora local (evita que `new Date(string)` lo interprete en UTC). */
export const parseLocalDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
