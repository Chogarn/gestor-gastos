import type { Metadata } from "next";
import { Suspense } from "react";
import PageFallback from "@/components/PageFallback";
import TransactionsSection from "@/components/TransactionsSection";

export const metadata: Metadata = { title: "Gastos · Gestor de gastos" };

export default function ExpensesPage() {
  // Suspense: la pestaña sale de `?tab=` (`useSearchParams`, ver lib/use-tab-param.ts)
  return (
    <Suspense fallback={<PageFallback />}>
      <TransactionsSection view="expenses" />
    </Suspense>
  );
}
