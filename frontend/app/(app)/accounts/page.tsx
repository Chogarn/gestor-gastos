import type { Metadata } from "next";
import AccountsView from "@/components/AccountsView";

export const metadata: Metadata = { title: "Cuentas · Gestor de gastos" };

export default function AccountsPage() {
  return <AccountsView />;
}
