"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { AccesoDifusiones } from "./acceso-difusiones";

/** Lugar del asistente de nueva difusión (T14). Mientras tanto, la dirección existe y lo explica. */
export function NuevaDifusionPage() {
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Nueva difusión" />
      <AccesoDifusiones sinPermiso={null}>
        {() => (
          <Card className="space-y-3 p-6">
            <p className="font-semibold">Estamos terminando esta pantalla</p>
            <p className="text-sm text-muted">Pronto podrás elegir la plantilla, la audiencia y enviar ahora o programar.</p>
            <Link href="/difusiones" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline">
              <ArrowLeft className="size-4" /> Volver a difusiones
            </Link>
          </Card>
        )}
      </AccesoDifusiones>
    </PageContainer>
  );
}
