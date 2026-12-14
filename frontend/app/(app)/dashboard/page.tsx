import type { Metadata } from "next";
import { Suspense } from "react";
import PageFallback from "@/components/PageFallback";
import Dashboard from "@/components/Dashboard";

export const metadata: Metadata = { title: "Panel · Gestor de gastos" };

export default function DashboardPage() {
  // Suspense: la pestaña sale de `?tab=` (`useSearchParams`, ver lib/use-tab-param.ts)
  return (
    <Suspense fallback={<PageFallback />}>
      <Dashboard />
    </Suspense>
  );
}
