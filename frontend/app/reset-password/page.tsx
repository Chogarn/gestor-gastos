import type { Metadata } from "next";
import ResetPassword from "@/components/ResetPassword";

export const metadata: Metadata = { title: "Contraseña nueva · Gestor de gastos" };

export default function ResetPasswordPage() {
  return <ResetPassword />;
}
