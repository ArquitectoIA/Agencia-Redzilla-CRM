import type { Prisma } from '../../generated/prisma/client.js';

/**
 * El usuario de un correo, sin distinguir mayúsculas (hay usuarios antiguos guardados tal como se escribieron).
 * La comparación insensible de la base usa `ILIKE`, donde `_` es un comodín: por eso se vuelve a comparar aquí.
 */
export async function findUserByEmail(db: Prisma.TransactionClient, email: string) {
  const buscado = email.trim().toLowerCase();
  const exacto = await db.user.findUnique({ where: { email: buscado } });
  if (exacto) return exacto;
  const parecidos = await db.user.findMany({ where: { email: { equals: buscado, mode: 'insensitive' } }, orderBy: { createdAt: 'asc' } });
  return parecidos.find((u) => u.email.toLowerCase() === buscado) ?? null;
}
