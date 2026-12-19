import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { VIGENCIA_DE_ENTRADA_MS } from './acciones-del-equipo.js';

export const ENTRADA_SIN_MOTIVO = 'ENTRADA_SIN_MOTIVO';
export const MENSAJE_ENTRADA_SIN_MOTIVO = 'Para entrar a esta cuenta indica el motivo (Empresas → Entrar).';

/**
 * G3 · ¿El operador anotó el motivo de entrar a esta cuenta hace poco? Lo exige el servidor: sin esa anotación el operador que no es
 * miembro de la cuenta no pasa, aunque la web se lo saltara.
 */
export async function operadorEntroConMotivo(prisma: Pick<PrismaService, 'auditLog'>, userId: string, accountId: string, ahora = new Date()): Promise<boolean> {
  const desde = new Date(ahora.getTime() - VIGENCIA_DE_ENTRADA_MS);
  const n = await prisma.auditLog.count({ where: { action: 'account.entered', actorId: userId, entity: 'Account', entityId: accountId, createdAt: { gte: desde } } });
  return n > 0;
}
