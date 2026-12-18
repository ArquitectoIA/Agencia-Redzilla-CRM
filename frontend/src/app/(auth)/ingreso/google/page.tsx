import type { Metadata } from "next";
import { IngresoGoogle } from "@/features/auth/components/ingreso-google";

export const metadata: Metadata = { title: "Entrando con Google" };

export default function IngresoGooglePage() {
  return <IngresoGoogle />;
}
