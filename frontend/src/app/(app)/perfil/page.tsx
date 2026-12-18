import type { Metadata } from "next";
import { PerfilPage } from "@/features/perfil/perfil-page";

export const metadata: Metadata = { title: "Perfil" };

export default function Page() {
  return <PerfilPage />;
}
