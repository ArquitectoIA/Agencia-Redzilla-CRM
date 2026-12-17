import { enlaceDeSoporte } from "@/features/shell/soporte";

/**
 * Calendario de Google Meet para la llamada gratis (`NEXT_PUBLIC_LLAMADA_URL`, solo https).
 * Sin enlace configurado, el botón escribe por WhatsApp pidiendo la llamada: nunca queda muerto.
 */
export function enlaceDeLlamada(numeroDelPanel?: string | null): string {
  const url = (process.env.NEXT_PUBLIC_LLAMADA_URL ?? "").trim();
  return url.startsWith("https://") ? url : enlaceDeSoporte("Hola, quiero agendar mi llamada gratis con Redzilla CRM.", numeroDelPanel);
}
