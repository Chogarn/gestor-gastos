import type { Metadata } from "next";
import VerifyEmail from "@/components/VerifyEmail";

export const metadata: Metadata = { title: "Confirmar correo · Gestor de gastos" };

export default function VerifyEmailPage() {
  return <VerifyEmail />;
}
