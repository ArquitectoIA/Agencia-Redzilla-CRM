"use client";

import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { GruposDeSoporte } from "./grupos-de-soporte";
import { NumeroDeAsistencia } from "./numero-de-asistencia";
import { VideosDeCapacitacion } from "./videos-de-capacitacion";

/** Administrador → «Soporte» (A7): grupos de WhatsApp pendientes, número de asistencia y videos de «Aprende». */
export function SoportePage() {
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Soporte" description="El grupo de WhatsApp de cada cuenta que paga, el número de asistencia y los videos de capacitación." />
      <GruposDeSoporte />
      <NumeroDeAsistencia />
      <VideosDeCapacitacion />
    </PageContainer>
  );
}
