import type { Metadata } from "next";
import { VerificarCorreo } from "@/features/auth/components/verificar-correo";

export const metadata: Metadata = { title: "Verificar correo" };

export default function VerificarPage() {
  return <VerificarCorreo />;
}
