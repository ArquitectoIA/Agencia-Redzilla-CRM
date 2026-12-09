import { Prisma } from '../../generated/prisma/client.js';

/**
 * Cuándo un mensaje del cliente cuenta como «sin leer» además de ser posterior a la última lectura de la persona:
 * solo si la IA no lo contestó. Se usa en los tres sitios donde se ve (el número de la lista, la vista «No leídas» y el número
 * del icono de la app) para que siempre coincidan.
 *
 * En el SQL, `m` es el mensaje del cliente y `c` su conversación. Está contestado cuando existe una respuesta de la IA, saliente,
 * enviada con éxito (no pendiente ni fallida) y posterior al mensaje. Si el chat está entregado a una persona (`HANDED_OFF`),
 * nada se da por contestado: el cliente espera a alguien y no debe pasar desapercibido.
 */
export const mensajeSinRespuestaDeIa = Prisma.sql`(
  c."aiState" = 'HANDED_OFF'
  OR NOT EXISTS (
    SELECT 1 FROM "Message" a
    WHERE a."conversationId" = m."conversationId" AND a."accountId" = m."accountId"
      AND a."direction" = 'OUTBOUND' AND a."senderType" = 'AI'
      AND a."status" IN ('SENT', 'DELIVERED', 'READ')
      AND a."createdAt" > m."createdAt"))`;
