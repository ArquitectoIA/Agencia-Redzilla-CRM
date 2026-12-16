import type { Metadata } from "next";
import { ClaveNuevaForm } from "@/features/auth/components/clave-nueva-form";

export const metadata: Metadata = { title: "Contraseña nueva" };

export default function ClaveNuevaPage() {
  return <ClaveNuevaForm />;
}
