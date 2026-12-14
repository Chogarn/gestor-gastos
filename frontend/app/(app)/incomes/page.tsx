import type { Metadata } from "next";
import { Suspense } from "react";
import PageFallback from "@/components/PageFallback";
import TransactionsSection from "@/components/TransactionsSection";

export const metadata: Metadata = { title: "Ingresos · Gestor de gastos" };

export default function IncomesPage() {
  // Suspense: la pestaña sale de `?tab=` (`useSearchParams`, ver lib/use-tab-param.ts)
  return (
    <Suspense fallback={<PageFallback />}>
      <TransactionsSection view="incomes" />
    </Suspense>
  );
}
