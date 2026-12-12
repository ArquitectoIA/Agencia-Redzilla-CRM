import type { AccountRole } from '../../generated/prisma/client.js';
import { MANAGE_ROLES, WRITE_ROLES } from '../../common/context/tenant-context.js';

export interface MiembroParaLlamada {
  userId: string;
  rol: AccountRole;
  conectado: boolean;
}

/**
 * A quién le suena una llamada que entra.
 * - Con persona asignada y conectada: solo a ella.
 * - Si no hay asignada, o no está conectada: a todo el equipo conectado que puede escribir.
 * - El observador nunca recibe el aviso.
 * - Si no hay nadie conectado no hay aviso en pantalla: se pide una notificación al dispositivo de la persona asignada
 *   y de la gerencia.
 */
export function destinatarios(datos: { asignadaId: string | null; miembros: MiembroParaLlamada[] }): { aviso: string[]; pushA: string[] } {
  const equipo = datos.miembros.filter((m) => WRITE_ROLES.includes(m.rol));
  const asignada = datos.asignadaId ? equipo.find((m) => m.userId === datos.asignadaId) : undefined;
  if (asignada?.conectado) return { aviso: [asignada.userId], pushA: [] };
  const conectados = equipo.filter((m) => m.conectado).map((m) => m.userId);
  if (conectados.length > 0) return { aviso: conectados, pushA: [] };
  const gerencia = equipo.filter((m) => MANAGE_ROLES.includes(m.rol)).map((m) => m.userId);
  const pushA = [...new Set([...(asignada ? [asignada.userId] : []), ...gerencia])];
  return { aviso: [], pushA };
}
