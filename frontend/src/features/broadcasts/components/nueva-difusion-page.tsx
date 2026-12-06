"use client";

import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { AccesoDifusiones } from "./acceso-difusiones";
import { AsistenteDifusion } from "./asistente-difusion";

/** Nueva difusión en cuatro pasos. Solo con permiso de difusiones; sin él, el mismo aviso que la lista. */
export function NuevaDifusionPage() {
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Nueva difusión" description="Elige la plantilla, de dónde salen los datos y a quién va. Nada se guarda hasta que la envías o la programas." />
      <AccesoDifusiones sinPermiso={null}>{() => <AsistenteDifusion />}</AccesoDifusiones>
    </PageContainer>
  );
}
