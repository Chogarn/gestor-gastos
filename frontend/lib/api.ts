// Las peticiones van al propio frontend y Next las reenvía al backend (ver next.config.ts)
const API_BASE = "/api";

export type Kind = "expense" | "income";

/** Nombres de argentinadatos.com; "bolsa" es el MEP (ver `DOLLAR_TYPES` en lib/currencies.ts) */
export type DollarType = "blue" | "oficial" | "bolsa" | "tarjeta";

export type User = {
  id: number;
  email: string;
  /** Nombre para mostrar (opcional) */
  name: string | null;
  /** Moneda principal (ISO 4217): en la que se suman resúmenes, presupuestos y gráficos */
  currency: string;
  /** Dólar para convertir entre pesos argentinos y dólares (ver `DOLLAR_TYPES`) */
  dollar_rate: DollarType;
  /** Usuario temporal del modo demo (se borra al cerrar sesión o a las 24 h) */
  is_demo: boolean;
  /** ISO 8601 */
  created_at: string | null;
};

/** Lo que se sabe del servidor sin iniciar sesión */
export type PublicConfig = {
  demo: boolean;
  /** "invite": solo los emails invitados pueden crear una cuenta */
  registration: "open" | "invite" | "closed";
  /** Correo de quien administra la instancia (página de privacidad) */
  contact: string | null;
  /** Nombre del responsable de los datos (página de privacidad) */
  owner: string | null;
};

export type Profile = User & {
  stats: { expenses: number; incomes: number; categories: number };
};

export type Category = {
  id: number;
  name: string;
  kind: Kind;
  /** Tope mensual (solo categorías de gasto); `null` = sin presupuesto puesto */
  budget: string | null;
  /** Emoji que acompaña al nombre; `null` = sin ícono */
  icon: string | null;
};

// Los gastos y los ingresos tienen exactamente los mismos campos
export type Transaction = {
  id: number;
  amount: string;
  description: string;
  date: string;
  category_id: number;
  category: string;
  category_icon: string | null;
  account_id: number;
  /** Nombre de la cuenta */
  account: string;
  /** Moneda de la cuenta: la de `amount` */
  currency: string;
  /** Cuánto vale 1 `currency` en la moneda principal (1 si es la misma) */
  exchange_rate: string;
  /** `amount` en la moneda principal, con la cotización del día del movimiento: es lo que
   * se suma en resúmenes, presupuestos y gráficos */
  base_amount: string;
  /** Plantilla recurrente que lo generó, o `null` si se cargó a mano */
  recurring_id?: number | null;
  /** Solo en gastos: si es una cuota de una compra en cuotas, cuál (si no, `null`) */
  installment?: { plan_id: number; number: number; total: number } | null;
};

/** `account_id` opcional: sin él, el backend usa la cuenta más antigua del usuario.
 * `exchange_rate` solo cuenta en cuentas en otra moneda; sin él, el backend usa la del día. */
export type TransactionInput = {
  amount: string;
  description: string;
  date: string;
  category_id: number;
  account_id?: number;
  exchange_rate?: string;
};

/** Compra en cuotas (ver `/installments`): cada cuota se genera como un gasto cuando llega
 * su mes; las que faltan solo existen como `pending`/`pending_amount`. */
export type InstallmentPlan = {
  id: number;
  description: string;
  total_amount: string;
  /** Cantidad total de cuotas (2 a 72) */
  installments: number;
  /** Monto de cada cuota (la primera puede llevar unos centavos más por el redondeo) */
  installment_amount: string;
  /** Fecha de compra = fecha de la primera cuota (YYYY-MM-DD) */
  first_date: string;
  category_id: number;
  category: string;
  category_icon: string | null;
  account_id: number;
  account: string;
  currency: string;
  /** Cuotas que ya son gastos */
  generated: number;
  pending: number;
  pending_amount: string;
  /** Fecha de la próxima cuota, o `null` si ya se generaron todas */
  next_date: string | null;
};

export type InstallmentPlanInput = {
  description: string;
  total_amount: string;
  installments: number;
  first_date: string;
  category_id: number;
  account_id?: number;
};

export type Expense = Transaction;
export type Income = Transaction;

export type Frequency = "weekly" | "monthly" | "yearly";

/** Plantilla de gasto o ingreso que se repite (ver `/recurring` y `backend/app/schedule.py`). */
export type RecurringTransaction = {
  id: number;
  kind: Kind;
  amount: string;
  description: string;
  category_id: number;
  category: string;
  category_icon: string | null;
  frequency: Frequency;
  /** 1 a 31, mensuales y anuales (null en semanales); en meses más cortos, el último día */
  day_of_month: number | null;
  /** 0 (lunes) a 6 (domingo), solo semanales */
  day_of_week: number | null;
  /** 1 a 12, solo anuales */
  month_of_year: number | null;
  /** YYYY-MM-DD, desde cuándo genera (inclusive) */
  start_date: string;
  /** Fin opcional: una fecha (inclusive) o una cantidad de repeticiones, nunca las dos */
  end_date: string | null;
  max_occurrences: number | null;
  active: boolean;
  /** Cuenta donde se cargan los movimientos que genera */
  account_id: number;
  account: string;
  currency: string;
  /** Próxima fecha desde hoy (aunque esté pausada); null si ya terminó */
  next_date: string | null;
  finished: boolean;
};

export type RecurringInput = Omit<
  RecurringTransaction,
  | "id"
  | "category"
  | "category_icon"
  | "account"
  | "account_id"
  | "currency"
  | "next_date"
  | "finished"
  | "start_date"
> & { account_id?: number; start_date?: string };

/** Un vencimiento de los próximos días: repetición de una recurrente o cuota de un plan. */
export type UpcomingItem = {
  source: "recurring" | "installment";
  source_id: number;
  kind: Kind;
  description: string;
  /** En la moneda de la cuenta (`currency`) */
  amount: string;
  currency: string;
  /** Estimado en la moneda principal con la cotización de hoy (null si no hay) */
  base_amount: string | null;
  date: string;
  category: string;
  account: string;
  /** "3/12" en las cuotas */
  installment: string | null;
};

export type AccountKind = "cash" | "bank" | "card" | "wallet" | "other";

/** Efectivo, banco, tarjeta... El saldo lo calcula el backend (no se guarda). */
export type Account = {
  id: number;
  name: string;
  kind: AccountKind;
  /** La de todos sus montos (saldo inicial, saldo, movimientos) */
  currency: string;
  initial_balance: string;
  /** Saldo inicial + ingresos - gastos + transferencias recibidas - enviadas */
  balance: string;
  /** `balance` en la moneda principal con la cotización de hoy (null si no hay) */
  base_balance: string | null;
};

export type AccountInput = {
  name: string;
  kind: AccountKind;
  currency: string;
  initial_balance: string;
};

/** Plata que pasa de una cuenta a otra: no es gasto ni ingreso */
export type Transfer = {
  id: number;
  from_account_id: number;
  from_account: string;
  to_account_id: number;
  to_account: string;
  /** Lo que sale, en la moneda de la cuenta de origen */
  amount: string;
  /** Lo que entra, en la moneda de la de destino (igual a `amount` si es la misma moneda) */
  to_amount: string;
  from_currency: string;
  to_currency: string;
  description: string;
  date: string;
};

/** `to_amount` solo entre monedas distintas; sin él, el backend usa la cotización del día */
export type TransferInput = {
  from_account_id: number;
  to_account_id: number;
  amount: string;
  to_amount?: string;
  description: string;
  date: string;
};

/** Meta de ahorro: suma sus aportes o, si tiene `account_id`, sigue el saldo de esa cuenta */
export type SavingsGoal = {
  id: number;
  name: string;
  target_amount: string;
  /** YYYY-MM-DD, opcional */
  target_date: string | null;
  account_id: number | null;
  account: string | null;
  /** La de la cuenta vinculada o, sin cuenta, la moneda principal */
  currency: string;
  saved: string;
  remaining: string;
  /** 0 a 100 */
  progress: number;
  completed: boolean;
  /** Pasó la fecha objetivo sin llegar */
  overdue: boolean;
  /** Cuánto ahorrar por mes para llegar a la fecha (null sin fecha, cumplida o vencida) */
  monthly_needed: string | null;
};

export type SavingsGoalInput = {
  name: string;
  target_amount: string;
  target_date: string | null;
  account_id: number | null;
};

/** Aporte (positivo) o retiro (negativo) de una meta sin cuenta vinculada */
export type GoalContribution = {
  id: number;
  goal_id: number;
  amount: string;
  date: string;
  note: string | null;
};

export type GoalContributionInput = Omit<GoalContribution, "id" | "goal_id">;

/** Qué columna del archivo es cada cosa (posición desde 0) */
export type ImportColumns = Partial<
  Record<"date" | "description" | "amount" | "debit" | "credit", number>
>;

/** Un movimiento leído de un resumen, todavía sin guardar (ver `backend/app/importing.py`) */
export type ImportRow = {
  date: string;
  description: string;
  /** Siempre positivo: el sentido lo da `kind` */
  amount: string;
  kind: Kind;
  /** Mismo comercio = misma clave; `merchant` es el nombre para mostrar */
  merchant_key: string;
  merchant: string;
  /** Sugerida, o `null` */
  category_id: number | null;
  /** Movimiento ya cargado que parece el mismo; `generated` = de una recurrente o una cuota */
  duplicate: { description: string; date: string; source: "manual" | "generated" | "transfer" } | null;
  /** Parece un pago entre cuentas propias; `other_account_id`, cuál sería la otra */
  transfer: boolean;
  other_account_id: number | null;
};

export type ImportPreview = {
  /** Primeras filas del archivo, para elegir las columnas a mano */
  sample: string[][];
  /** `null` si no se reconocieron: hay que preguntarlas (y `rows` también es `null`) */
  columns: ImportColumns | null;
  /** Qué son los importes positivos; `null` si hay columnas separadas y no hay duda */
  positive: Kind | null;
  /** Filas con fecha pero sin un importe que se entienda */
  skipped: number;
  rows: ImportRow[] | null;
};

/** Con `category_id` es un gasto o ingreso; con `other_account_id`, una transferencia */
export type ImportItem = Pick<ImportRow, "date" | "description" | "amount" | "kind"> &
  ({ category_id: number } | { other_account_id: number });

/** Ids de lo que se creó: es también lo que hay que mandar para deshacer */
export type ImportResult = { expense: number[]; income: number[]; transfer: number[] };

export type CategoryTotal = {
  category_id: number;
  category: string;
  icon: string | null;
  total: string;
};

export type Summary = {
  month: string;
  /** Total de gastos del mes */
  total: string;
  income_total: string;
  balance: string;
  by_category: CategoryTotal[];
  income_by_category: CategoryTotal[];
};

export type Granularity = "day" | "week" | "month" | "year";

export type PeriodTotals = {
  /** Clave del periodo: YYYY-MM-DD (día/semana), YYYY-MM (mes) o YYYY (año) */
  period: string;
  income_total: string;
  expense_total: string;
  balance: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Sesión caducada o inexistente (los componentes protegidos redirigen a /login) */
export const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    // Un formulario con archivo lleva su propio Content-Type, que pone el navegador
    headers:
      init?.body instanceof FormData
        ? init.headers
        : { "Content-Type": "application/json", ...init?.headers },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(res, body);
  return body as T;
}

/** Respuesta no-OK -> ApiError con los errores por campo del backend (`{errors: {...}}`) */
function apiError(res: Response, body: { errors?: Record<string, string> }): ApiError {
  const fields = body.errors ?? {};
  return new ApiError(Object.values(fields).join(". ") || "Error inesperado", res.status, fields);
}

/** Descarga un archivo (GET): su contenido y el nombre que propone el backend en
 * `Content-Disposition`. Los errores llegan como JSON, igual que en `request`. */
async function download(path: string, fallbackName: string) {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw apiError(res, await res.json().catch(() => ({})));
  const match = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "");
  return { blob: await res.blob(), filename: match?.[1] ?? fallbackName };
}

export type ListOptions = {
  month?: string;
  categoryId?: number;
  accountId?: number;
  limit?: number;
  /** Texto a buscar en la descripción o el nombre de la categoría */
  q?: string;
  /** YYYY-MM-DD, incluido */
  dateFrom?: string;
  /** YYYY-MM-DD, incluido */
  dateTo?: string;
  /** Como texto decimal ("12.5"), tal cual sale de un `<input type="number">` */
  minAmount?: string;
  maxAmount?: string;
};

/** Filtros de `ListOptions` -> query string del backend (sin el "?") */
function listParams(opts: ListOptions): string {
  const params = new URLSearchParams();
  if (opts.month) params.set("month", opts.month);
  if (opts.categoryId) params.set("category_id", String(opts.categoryId));
  if (opts.accountId) params.set("account_id", String(opts.accountId));
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.q) params.set("q", opts.q);
  if (opts.dateFrom) params.set("date_from", opts.dateFrom);
  if (opts.dateTo) params.set("date_to", opts.dateTo);
  if (opts.minAmount) params.set("min_amount", opts.minAmount);
  if (opts.maxAmount) params.set("max_amount", opts.maxAmount);
  return params.toString();
}

/** Endpoints CRUD de gastos (`/expenses`) o de ingresos (`/incomes`): tienen el mismo contrato. */
function transactionsApi(path: "/expenses" | "/incomes") {
  return {
    /** Más recientes primero. Sin filtros devuelve todo el histórico; `limit` acota el número.
     * Los filtros se combinan; ver `backend/app/filters.py` (`q` busca en descripción y
     * categoría; fechas y montos incluyen ambos extremos). */
    list: (opts: ListOptions = {}) => {
      const query = listParams(opts);
      return request<Transaction[]>(query ? `${path}?${query}` : path);
    },
    /** CSV para Excel con lo mismo que devolvería `list` con esos filtros, pero sin límite
     * de filas (ver `backend/app/export.py`). */
    exportCsv: (opts: Omit<ListOptions, "limit"> = {}) => {
      const query = listParams(opts);
      return download(`${path}/export${query ? `?${query}` : ""}`, `${path.slice(1)}.csv`);
    },
    /** Categoría que el usuario suele usar con una descripción así (igual, que empiece
     * igual o con la misma primera palabra), o `null` si no hay nada parecido. Solo mira sus
     * propios movimientos de este tipo; ver `backend/app/suggest.py`. */
    suggestCategory: (description: string) =>
      request<{ category_id: number | null }>(
        `${path}/suggest-category?${new URLSearchParams({ description })}`,
      ).then((r) => r.category_id),
    create: (data: TransactionInput) =>
      request<Transaction>(path, { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: TransactionInput) =>
      request<Transaction>(`${path}/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    // keepalive: el borrado con "Deshacer" se manda al irse el aviso, que puede ser justo
    // al cerrar la pestaña (pagehide); sin esto el navegador podría cortar el pedido
    remove: (id: number) => request<void>(`${path}/${id}`, { method: "DELETE", keepalive: true }),
  };
}

export const api = {
  me: () => request<User>("/auth/me"),
  /** Con verificación de correo no abre la sesión: responde `verification_pending` (siempre
   * igual, exista o no la cuenta). Ver `backend/app/verification.py`.
   * `referencia`: el campo trampa del formulario; una persona siempre lo manda vacío. */
  register: (email: string, password: string, referencia: string) =>
    request<User | { verification_pending: true }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, referencia }),
    }),
  resendVerification: (email: string) =>
    request<unknown>("/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  /** `token`: el del enlace del correo */
  verifyEmail: (token: string) =>
    request<void>("/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) }),
  forgotPassword: (email: string) =>
    request<unknown>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (token: string, password: string) =>
    request<void>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    }),
  login: (email: string, password: string) =>
    request<User>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  /** Si el servidor está en modo demo (ver `backend/app/demo.py`) y quién puede registrarse */
  config: () => request<PublicConfig>("/config"),
  /** Crea un usuario demo con datos de ejemplo y abre su sesión */
  startDemo: () => request<User>("/auth/demo", { method: "POST" }),

  profile: () => request<Profile>("/profile"),
  updateProfile: (fields: { name: string; currency: string; dollar_rate: DollarType }) =>
    request<Profile>("/profile", { method: "PATCH", body: JSON.stringify(fields) }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>("/profile/password", {
      method: "PUT",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),

  /** JSON con todo lo que la app guarda del usuario (ver `backend/app/user_data.py`) */
  exportData: () => download("/profile/export", "gestor-gastos.json"),
  /** Borra la cuenta y todos sus datos, sin vuelta atrás */
  deleteAccount: (password: string) =>
    request<void>("/profile/delete", { method: "POST", body: JSON.stringify({ password }) }),

  categories: () => request<Category[]>("/categories"),
  createCategory: (name: string, kind: Kind, icon: string | null = null) =>
    request<Category>("/categories", {
      method: "POST",
      body: JSON.stringify({ name, kind, icon }),
    }),
  deleteCategory: (id: number) =>
    request<void>(`/categories/${id}`, { method: "DELETE" }),
  /** Nombre y/o ícono: solo cambia lo que venga */
  updateCategory: (id: number, fields: { name?: string; icon?: string | null }) =>
    request<Category>(`/categories/${id}`, { method: "PUT", body: JSON.stringify(fields) }),
  updateCategoryBudget: (id: number, budget: string | null) =>
    request<Category>(`/categories/${id}`, { method: "PUT", body: JSON.stringify({ budget }) }),

  expenses: transactionsApi("/expenses"),
  incomes: transactionsApi("/incomes"),

  recurring: {
    list: (kind: Kind) => request<RecurringTransaction[]>(`/recurring?kind=${kind}`),
    create: (data: RecurringInput) =>
      request<RecurringTransaction>("/recurring", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: RecurringInput) =>
      request<RecurringTransaction>(`/recurring/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    remove: (id: number) => request<void>(`/recurring/${id}`, { method: "DELETE" }),
    /** Repeticiones de las activas y cuotas, de hoy a `days` días */
    upcoming: (days = 30) => request<UpcomingItem[]>(`/recurring/upcoming?days=${days}`),
  },

  installments: {
    list: () => request<InstallmentPlan[]>("/installments"),
    create: (data: InstallmentPlanInput) =>
      request<InstallmentPlan>("/installments", { method: "POST", body: JSON.stringify(data) }),
    /** Recalcula todas las cuotas ya generadas con los datos nuevos */
    update: (id: number, data: InstallmentPlanInput) =>
      request<InstallmentPlan>(`/installments/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    /** Borra también las cuotas ya generadas */
    remove: (id: number) => request<void>(`/installments/${id}`, { method: "DELETE" }),
  },

  accounts: {
    list: () => request<Account[]>("/accounts"),
    create: (data: AccountInput) =>
      request<Account>("/accounts", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: Partial<AccountInput>) =>
      request<Account>(`/accounts/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    remove: (id: number) => request<void>(`/accounts/${id}`, { method: "DELETE" }),
  },

  transfers: {
    list: () => request<Transfer[]>("/transfers"),
    create: (data: TransferInput) =>
      request<Transfer>("/transfers", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: TransferInput) =>
      request<Transfer>(`/transfers/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    remove: (id: number) => request<void>(`/transfers/${id}`, { method: "DELETE" }),
  },

  imports: {
    /** Lee el archivo y propone qué hacer con cada movimiento; no guarda nada */
    preview: (
      file: File,
      accountId: number,
      choices: { columns?: ImportColumns; positive?: Kind } = {},
    ) => {
      const form = new FormData();
      form.set("file", file);
      form.set("account_id", String(accountId));
      if (choices.columns) form.set("columns", JSON.stringify(choices.columns));
      if (choices.positive) form.set("positive", choices.positive);
      return request<ImportPreview>("/import/preview", { method: "POST", body: form });
    },
    /** Guarda todos o ninguno */
    save: (accountId: number, rows: ImportItem[]) =>
      request<ImportResult>("/import", {
        method: "POST",
        body: JSON.stringify({ account_id: accountId, rows }),
      }),
    undo: (created: ImportResult) =>
      request<{ deleted: number }>("/import/undo", {
        method: "POST",
        body: JSON.stringify(created),
      }),
  },

  goals: {
    list: () => request<SavingsGoal[]>("/goals"),
    create: (data: SavingsGoalInput) =>
      request<SavingsGoal>("/goals", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: SavingsGoalInput) =>
      request<SavingsGoal>(`/goals/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    /** Borra también sus aportes */
    remove: (id: number) => request<void>(`/goals/${id}`, { method: "DELETE" }),
    contributions: (id: number) => request<GoalContribution[]>(`/goals/${id}/contributions`),
    /** Aporte o retiro (monto negativo); devuelve la meta actualizada */
    contribute: (id: number, data: GoalContributionInput) =>
      request<SavingsGoal>(`/goals/${id}/contributions`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    removeContribution: (id: number, contributionId: number) =>
      request<SavingsGoal>(`/goals/${id}/contributions/${contributionId}`, { method: "DELETE" }),
  },

  /** Cuánto vale 1 `from` en la moneda principal ese día; `rate: null` si no se pudo obtener */
  rate: (from: string, date: string) =>
    request<{ from: string; to: string; date: string; rate: string | null }>(
      `/rates?${new URLSearchParams({ from, date })}`,
    ),

  summary: (month: string) => request<Summary>(`/summary?month=${month}`),
  /** `periods` periodos de la granularidad indicada, terminando en `end` (YYYY-MM-DD) */
  history: (granularity: Granularity, periods: number, end: string) =>
    request<{ granularity: Granularity; periods: PeriodTotals[] }>(
      `/summary/history?granularity=${granularity}&periods=${periods}&end=${end}`,
    ),
};

/** La moneda real sale de `user.currency` (ver `useFormatMoney` en `lib/user-context.tsx`);
 * "USD" acá es solo un valor de respaldo antes de tener el usuario cargado.
 * `useGrouping: "always"`: la regla del español genérico no separa los miles en números de
 * 4 cifras ("1405,28"), pero sí en los de 5 ("12.405,28") — en una lista de montos eso se
 * lee desparejo, así que se fuerza el separador siempre ("1.405,28"). */
export const formatMoney = (value: string | number, currency: string = "USD") =>
  new Intl.NumberFormat("es", { style: "currency", currency, useGrouping: "always" }).format(
    Number(value),
  );
