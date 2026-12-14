"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useTabParam } from "@/lib/use-tab-param";
import {
  Account,
  AccountKind,
  ApiError,
  Category,
  CategoryTotal,
  SavingsGoal,
  Transfer,
  api,
  isUnauthorized,
} from "@/lib/api";
import { ACCOUNT_KIND_LABELS } from "@/lib/accounts";
import { currentMonth } from "@/lib/dates";
import BudgetsCard from "./BudgetsCard";
import MonthPicker from "./MonthPicker";
import { formatDayHeader } from "@/lib/transactions";
import { heroBand, heroLabel } from "@/lib/styles";
import { useFormatMoney, useUser } from "@/lib/user-context";
import AccountModal from "./AccountModal";
import GoalsSection from "./GoalsSection";
import { BankIcon, CardIcon, CashIcon, DotsIcon, FlagIcon, PencilIcon, TargetIcon, TrashIcon, WalletIcon } from "./icons";
import { TabList, TabPanel } from "./Tabs";
import Money from "./Money";
import { Loading, Skeleton } from "./Skeleton";
import TransferModal from "./TransferModal";
import { useConfirm, useToast } from "./Feedback";

const primaryButton =
  "rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50";
const secondaryButton =
  "rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
const editButton =
  "rounded-md p-1.5 text-emerald-700 hover:bg-zinc-100 dark:text-emerald-400 dark:hover:bg-zinc-900";
const deleteButton = "rounded-md p-1.5 text-red-600 hover:bg-zinc-100 dark:hover:bg-zinc-900";
// Editar/borrar sobre el degradé de las tarjetas de cuenta
const cardButton = "rounded-md p-1.5 text-white/85 hover:bg-white/15 hover:text-white";

/**
 * Cada cuenta se ve como una tarjeta del color de su tipo. Todos los degradés son tonos
 * 700–900 para que el texto blanco (también el chico) tenga contraste AA. El tipo sigue
 * siendo solo una etiqueta: no cambia cómo se calcula el saldo.
 */
const KIND_STYLE: Record<AccountKind, { gradient: string; icon: React.ReactNode }> = {
  cash: { gradient: "from-emerald-700 to-teal-900", icon: <CashIcon /> },
  bank: { gradient: "from-sky-700 to-blue-900", icon: <BankIcon /> },
  card: { gradient: "from-zinc-700 to-zinc-900", icon: <CardIcon /> },
  wallet: { gradient: "from-violet-700 to-indigo-900", icon: <WalletIcon /> },
  other: { gradient: "from-slate-600 to-slate-800", icon: <DotsIcon /> },
};

type AccountsTab = "cuentas" | "presupuestos" | "metas";
const ACCOUNTS_TABS = [
  { value: "cuentas" as const, label: "Cuentas", icon: <WalletIcon /> },
  { value: "presupuestos" as const, label: "Presupuestos", icon: <TargetIcon /> },
  { value: "metas" as const, label: "Metas", icon: <FlagIcon /> },
];
const ACCOUNTS_TAB_VALUES: readonly AccountsTab[] = ACCOUNTS_TABS.map((t) => t.value);

/**
 * Página Cuentas, con tres pestañas en la barra de abajo (igual que el resto de las
 * páginas): "Cuentas" — saldo total, una tarjeta por cuenta (efectivo, banco, tarjeta...)
 * con su saldo y las transferencias entre cuentas —, "Presupuestos" — el tope mensual de
 * cada categoría de gasto (`BudgetsCard`), con su propio selector de mes — y "Metas" — las
 * metas de ahorro (`GoalsSection`): las herramientas para planificar la plata, juntas. Los
 * saldos los calcula el backend; acá solo se suman para el total. Todo se pide junto (ver
 * los efectos), así que cambiar de pestaña no vuelve a pedir nada.
 */
export default function AccountsView() {
  const confirm = useConfirm();
  const toast = useToast();
  const router = useRouter();
  const formatMoney = useFormatMoney();
  const { user } = useUser();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [error, setError] = useState("");
  // Cuenta en edición: `null` = cerrado, "new" = alta
  const [editingAccount, setEditingAccount] = useState<Account | "new" | null>(null);
  const [editingTransfer, setEditingTransfer] = useState<Transfer | "new" | null>(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  const goToLogin = () => router.replace("/login");
  const [tab, setTab] = useTabParam(ACCOUNTS_TAB_VALUES, "cuentas");
  const tabsId = useId();
  // Presupuestos: categorías de gasto (traen el tope) y lo gastado en el mes elegido
  const [budgetMonth, setBudgetMonth] = useState(currentMonth);
  const [expenseCategories, setExpenseCategories] = useState<Category[]>([]);
  const [spentByCategory, setSpentByCategory] = useState<CategoryTotal[]>([]);

  useEffect(() => {
    let cancelled = false;
    // Metas junto con las cuentas: una meta vinculada sigue el saldo de una cuenta, así que
    // cualquier cambio acá (transferencia, saldo inicial) también la mueve.
    Promise.all([api.accounts.list(), api.transfers.list(), api.goals.list(), api.categories()])
      .then(([accs, trs, gls, cats]) => {
        if (cancelled) return;
        setAccounts(accs);
        setTransfers(trs);
        setGoals(gls);
        setExpenseCategories(cats.filter((c) => c.kind === "expense"));
      })
      .catch((err) => {
        if (cancelled) return;
        if (isUnauthorized(err)) router.replace("/login");
        else setError("No se pudo conectar con el servidor. ¿Está el backend en marcha?");
      });
    return () => {
      cancelled = true;
    };
  }, [router, version]);

  // Aparte: cambiar el mes de Presupuestos solo vuelve a pedir el resumen de ese mes
  useEffect(() => {
    let cancelled = false;
    api
      .summary(budgetMonth)
      .then((sum) => {
        if (!cancelled) setSpentByCategory(sum.by_category);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isUnauthorized(err)) router.replace("/login");
        else setError("No se pudo conectar con el servidor. ¿Está el backend en marcha?");
      });
    return () => {
      cancelled = true;
    };
  }, [router, budgetMonth, version]);

  async function removeAccount(account: Account) {
    if (!(await confirm({ title: `¿Borrar la cuenta "${account.name}"?` }))) return;
    try {
      await api.accounts.remove(account.id);
    } catch (err) {
      if (isUnauthorized(err)) goToLogin();
      // 409: es la única cuenta o tiene movimientos; el mensaje del backend lo explica
      else setError(err instanceof ApiError ? err.message : "No se pudo borrar");
      return;
    }
    setError("");
    reload();
    toast({ message: `Cuenta "${account.name}" borrada` });
  }

  async function removeTransfer(transfer: Transfer) {
    if (!(await confirm({ title: `¿Borrar la transferencia "${transfer.description}"?` }))) return;
    try {
      await api.transfers.remove(transfer.id);
    } catch (err) {
      if (isUnauthorized(err)) goToLogin();
      else setError("No se pudo borrar");
      return;
    }
    setError("");
    reload();
    toast({ message: "Transferencia borrada" });
  }

  if (!accounts) {
    return (
      <main className="mx-auto w-full max-w-6xl px-6 py-6">
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : (
          // Misma forma que la página: saldo total arriba y una tarjeta por cuenta
          <Loading className="space-y-6">
            <Skeleton className="h-44 rounded-xl" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-32 rounded-xl" />
              <Skeleton className="h-32 rounded-xl" />
            </div>
          </Loading>
        )}
      </main>
    );
  }

  // En la moneda principal: las cuentas en otra moneda entran con la cotización de hoy. Si
  // de alguna no hay cotización, queda afuera del total y se avisa debajo.
  const total = accounts.reduce((sum, a) => sum + Number(a.base_balance ?? 0), 0);
  const withoutRate = accounts.filter((a) => a.base_balance === null);
  const multiCurrency = accounts.some((a) => a.currency !== user.currency);
  const canTransfer = accounts.length >= 2;

  return (
    // pb-28: lugar para la barra de pestañas fija abajo (acá no hay botón flotante "+")
    <main className="mx-auto w-full max-w-6xl space-y-6 px-6 pt-6 pb-28">
      {error && (
        <p
          role="alert"
          className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {error}
        </p>
      )}

      <TabList
        id={tabsId}
        label="Secciones de cuentas"
        items={ACCOUNTS_TABS}
        value={tab}
        onChange={setTab}
      />

      <TabPanel id={tabsId} value="cuentas" activeValue={tab}>
        <div className="space-y-6">
          <section className="overflow-hidden rounded-xl border border-zinc-200/80 bg-background p-6 text-center shadow-sm dark:border-zinc-800">
            <div className={heroBand(total < 0)}>
              <p className={heroLabel}>Saldo total</p>
              <p className="mt-1 text-4xl font-semibold">
                <Money value={total} />
              </p>
              {multiCurrency && (
                <p className="mt-2 text-xs text-white/85">
                  {withoutRate.length > 0
                    ? `Sin cotización para ${withoutRate.map((a) => a.name).join(", ")}: no está incluida`
                    : "Las cuentas en otra moneda, convertidas con la cotización de hoy"}
                </p>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button onClick={() => setEditingAccount("new")} className={primaryButton}>
                + Nueva cuenta
              </button>
              <button
                onClick={() => setEditingTransfer("new")}
                disabled={!canTransfer}
                title={canTransfer ? undefined : "Necesitas al menos dos cuentas"}
                className={secondaryButton}
              >
                Transferir
              </button>
            </div>
          </section>

          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.map((a) => {
              const balance = Number(a.balance);
              return (
                <li
                  key={a.id}
                  className={`flex min-h-40 flex-col rounded-2xl bg-linear-to-br p-5 text-white shadow-md ${KIND_STYLE[a.kind].gradient}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                        {KIND_STYLE[a.kind].icon}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-medium tracking-wide text-white/80 uppercase">
                          {ACCOUNT_KIND_LABELS[a.kind]}
                        </p>
                        <h2 className="truncate font-medium">{a.name}</h2>
                      </div>
                    </div>
                    <div className="flex shrink-0">
                      <button
                        onClick={() => setEditingAccount(a)}
                        aria-label={`Editar ${a.name}`}
                        className={cardButton}
                      >
                        <PencilIcon />
                      </button>
                      <button
                        onClick={() => removeAccount(a)}
                        aria-label={`Borrar ${a.name}`}
                        className={cardButton}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </div>
                  <div className="mt-auto pt-4">
                    {/* Sobre el degradé no hay rojo legible: un saldo negativo se marca con una
                        etiqueta además del signo (en una tarjeta de crédito es la deuda) */}
                    {balance < 0 && (
                      <span className="mb-1 inline-block rounded-full bg-white/20 px-2 py-0.5 text-xs font-medium">
                        {a.kind === "card" ? "Deuda" : "Saldo negativo"}
                      </span>
                    )}
                    <p className="text-2xl font-semibold">
                      <Money value={balance} currency={a.currency} />
                    </p>
                    {a.currency !== user.currency && a.base_balance !== null && (
                      <p className="text-sm text-white/85 tabular-nums">≈ {formatMoney(a.base_balance)}</p>
                    )}
                    <p className="mt-1 text-xs text-white/80 tabular-nums">
                      Saldo inicial: {formatMoney(a.initial_balance, a.currency)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <section className="rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800">
            <h2 className="mb-1 font-medium">Transferencias</h2>
            <p className="mb-4 text-sm text-zinc-500">
              Plata que pasa de una cuenta a otra. No cuenta como gasto ni como ingreso.
            </p>
            {transfers.length === 0 ? (
              <p className="py-6 text-center text-sm text-zinc-500">
                {canTransfer
                  ? "Todavía no hay transferencias."
                  : "Crea una segunda cuenta para poder transferir entre ellas."}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {transfers.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {t.from_account} → {t.to_account}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {formatDayHeader(t.date)} · {t.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-2 text-right text-sm font-medium tabular-nums">
                        {formatMoney(t.amount, t.from_currency)}
                        {/* Entre monedas distintas, también lo que entró */}
                        {t.to_currency !== t.from_currency && (
                          <span className="block text-xs font-normal text-zinc-500">
                            → {formatMoney(t.to_amount, t.to_currency)}
                          </span>
                        )}
                      </span>
                      <button
                        onClick={() => setEditingTransfer(t)}
                        aria-label={`Editar transferencia ${t.description}`}
                        className={editButton}
                      >
                        <PencilIcon />
                      </button>
                      <button
                        onClick={() => removeTransfer(t)}
                        aria-label={`Borrar transferencia ${t.description}`}
                        className={deleteButton}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </TabPanel>

      <TabPanel id={tabsId} value="presupuestos" activeValue={tab}>
        <header className="mb-4 flex justify-end">
          <MonthPicker value={budgetMonth} onChange={setBudgetMonth} />
        </header>
        <BudgetsCard
          categories={expenseCategories}
          byCategory={spentByCategory}
          onChanged={reload}
          onUnauthorized={goToLogin}
        />
      </TabPanel>

      <TabPanel id={tabsId} value="metas" activeValue={tab}>
        <GoalsSection
          goals={goals}
          accounts={accounts}
          onChanged={() => {
            setError("");
            reload();
          }}
          onUnauthorized={goToLogin}
          onError={setError}
        />
      </TabPanel>

      {editingAccount && (
        <AccountModal
          editing={editingAccount === "new" ? null : editingAccount}
          onClose={() => setEditingAccount(null)}
          onSaved={reload}
          onUnauthorized={goToLogin}
        />
      )}
      {editingTransfer && (
        <TransferModal
          accounts={accounts}
          editing={editingTransfer === "new" ? null : editingTransfer}
          onClose={() => setEditingTransfer(null)}
          onSaved={reload}
          onUnauthorized={goToLogin}
        />
      )}
    </main>
  );
}
