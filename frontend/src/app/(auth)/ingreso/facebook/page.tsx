import type { Metadata } from "next";
import { IngresoGoogle } from "@/features/auth/components/ingreso-google";

export const metadata: Metadata = { title: "Entrando con Facebook" };

/** Quien ya entró antes con Facebook vuelve aquí con la sesión lista: es la misma pantalla de «Entrando…» de Google. */
export default function IngresoFacebookPage() {
  return <IngresoGoogle />;
}
