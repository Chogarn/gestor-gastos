import type { Metadata } from "next";
import ImportView from "@/components/ImportView";

export const metadata: Metadata = { title: "Importar resumen · Gestor de gastos" };

export default function ImportPage() {
  return <ImportView />;
}
