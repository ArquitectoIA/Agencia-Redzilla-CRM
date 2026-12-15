import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** Tope de correos por dirección en la ventana: que nadie llene el buzón de otra persona. */
export const MAX_CORREOS_POR_VENTANA = 3;
export const VENTANA_DE_CORREOS_MS = 15 * 60_000;

/** Contar y crear, de a uno por dirección: peticiones simultáneas no se saltan el tope. */
export function deAUno<T>(prisma: PrismaService, clave: string, tarea: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clave}))`;
    return tarea(tx);
  });
}
