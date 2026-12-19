import type { Channel, HistorialDelTelefono } from "../api/settings.service";

/** B2 · Lo que se le cuenta a la persona sobre el traslado del historial de su app de WhatsApp Business. */
export function textoDelHistorial(h: HistorialDelTelefono): { texto: string; enCurso: boolean; detalle?: string } {
  const fuera = h.omitidas > 0 ? `${h.omitidas} ${h.omitidas === 1 ? "persona quedó fuera" : "personas quedaron fuera"} por el límite de contactos de tu plan.` : undefined;
  switch (h.estado) {
    case "PEDIDO":
      return { texto: "Pidiendo tu historial a WhatsApp…", enCurso: true };
    case "EN_CURSO":
      return { texto: `Trayendo tu historial… ${Math.round(h.progreso)} %`, enCurso: true, detalle: fuera };
    case "LISTO":
      return { texto: "Historial de tu teléfono traído", enCurso: false, detalle: fuera };
    case "NO_COMPARTIDO":
      return { texto: "No se trajo el historial: elegiste no compartirlo desde la app de tu teléfono.", enCurso: false };
    default:
      return { texto: "No pudimos pedir el historial de tu teléfono. Escribe a asistencia y te ayudamos.", enCurso: false };
  }
}

/** ¿Algún canal sigue trayendo su historial? Mientras sí, la lista de canales se refresca sola. */
export const hayHistorialEnCurso = (canales: Channel[] | undefined) => !!canales?.some((c) => c.settings?.history && textoDelHistorial(c.settings.history).enCurso);
