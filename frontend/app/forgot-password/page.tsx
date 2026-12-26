import type { Metadata } from "next";
import ForgotPassword from "@/components/ForgotPassword";

export const metadata: Metadata = { title: "Recuperar contraseña · Gestor de gastos" };

export default function ForgotPasswordPage() {
  return <ForgotPassword />;
}
