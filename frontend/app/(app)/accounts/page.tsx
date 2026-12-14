import type { Metadata } from "next";
import { Suspense } from "react";
import AccountsView from "@/components/AccountsView";
import PageFallback from "@/components/PageFallback";

export const metadata: Metadata = { title: "Cuentas · Gestor de gastos" };

export default function AccountsPage() {
  // Suspense: la pestaña sale de `?tab=` (`useSearchParams`, ver lib/use-tab-param.ts)
  return (
    <Suspense fallback={<PageFallback />}>
      <AccountsView />
    </Suspense>
  );
}
