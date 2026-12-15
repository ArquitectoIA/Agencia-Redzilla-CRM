import type { Metadata } from "next";
import { RegistroForm } from "@/features/auth/components/registro-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegistroPage() {
  return <RegistroForm />;
}
