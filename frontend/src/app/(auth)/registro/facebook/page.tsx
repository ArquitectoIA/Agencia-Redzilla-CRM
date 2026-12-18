import type { Metadata } from "next";
import { FacebookConfirmar } from "@/features/auth/components/facebook-confirmar";

export const metadata: Metadata = { title: "Crear cuenta con Facebook" };

export default function RegistroFacebookPage() {
  return <FacebookConfirmar />;
}
