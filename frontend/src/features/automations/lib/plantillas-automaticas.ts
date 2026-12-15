import type { MessageTemplate } from "@/features/inbox/types";

/** Las plantillas que se pueden enviar solas (flujos y secuencias): aprobadas, admitidas, con un dato como máximo y sin archivo por elegir. */
export function plantillasAutomaticas(templates: MessageTemplate[] | undefined) {
  const usable = (templates ?? []).filter((t) => t.status === "APPROVED" && !t.structure.unsupported && !t.structure.needsMedia && t.structure.slots.length <= 1);
  return [...new Map(usable.map((t) => [`${t.name}|${t.language}`, t])).values()];
}

/** La plantilla guardada en el paso ya no está entre las que se pueden elegir. */
export function plantillaYaNoDisponible(step: { templateName?: string; templateLanguage?: string }, templates: MessageTemplate[] | undefined) {
  return !!step.templateName && !plantillasAutomaticas(templates).some((t) => t.name === step.templateName && t.language === step.templateLanguage);
}
