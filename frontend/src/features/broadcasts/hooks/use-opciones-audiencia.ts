"use client";

import { useTags } from "@/features/contacts/hooks/use-contacts";
import { usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { useMembers } from "@/features/team/hooks/use-team";
import type { NombresDeFiltros } from "../lib/borrador";

/** Las opciones que hoy existen para cada filtro de audiencia (etiquetas, etapas, responsables y números de WhatsApp). */
export function useOpcionesDeAudiencia(): { cargando: boolean; error: boolean; opciones: NombresDeFiltros } {
  const etiquetas = useTags();
  const embudos = usePipelines();
  const equipo = useMembers();
  const canales = useChannels();
  const varios = (embudos.data ?? []).length > 1;
  return {
    cargando: etiquetas.isPending || embudos.isPending || equipo.isPending || canales.isPending,
    error: !!(etiquetas.error || embudos.error || equipo.error || canales.error),
    opciones: {
      etiquetas: (etiquetas.data ?? []).map((t) => ({ id: t.id, nombre: t.name })),
      etapas: (embudos.data ?? []).flatMap((p) => p.stages.map((s) => ({ id: s.id, nombre: varios ? `${p.name}: ${s.name}` : s.name }))),
      responsables: (equipo.data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER").map((m) => ({ id: m.userId, nombre: m.name })),
      numeros: (canales.data ?? []).filter((c) => c.type === "WHATSAPP").map((c) => ({ id: c.id, nombre: c.name })),
    },
  };
}
