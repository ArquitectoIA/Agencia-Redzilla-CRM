import type { Metadata } from "next";
import { GoogleNegocio } from "@/features/auth/components/google-negocio";

export const metadata: Metadata = { title: "Crear cuenta con Google" };

export default function RegistroGooglePage() {
  return <GoogleNegocio />;
}
