import { Prisma } from '../../generated/prisma/client.js';

/**
 * Chat silencioso de una difusión (R33): un chat resuelto donde la persona nunca escribió y lo único que el equipo le envió
 * fue mensajes de difusión (llave `bc:`). Se deduce de datos que ya existen, sin una marca propia: en cuanto la persona
 * responde, el chat se reabre (deja de estar resuelto y tiene un mensaje entrante) y pasa a contar como cualquier otro.
 * Los informes y la API pública lo dejan fuera hasta entonces; la bandeja ya lo oculta por estar resuelto.
 */
export const chatSilencioso: Prisma.ConversationWhereInput = {
  status: 'RESOLVED',
  lastInboundAt: null,
  messages: {
    some: { direction: 'OUTBOUND', clientId: { startsWith: 'bc:' } },
    none: { direction: 'OUTBOUND', type: { not: 'NOTE' }, OR: [{ clientId: null }, { clientId: { not: { startsWith: 'bc:' } } }] },
  },
};

/** Lo contrario: los chats que sí cuentan. Se suma con `AND` al filtro de cualquier consulta de conversaciones. */
export const noEsChatSilencioso: Prisma.ConversationWhereInput = { NOT: chatSilencioso };

/** La misma condición para consultas con SQL directo sobre `"Conversation"` (sin alias). Se usa dentro de un `WHERE ... AND`. */
export const noEsChatSilenciosoSql = Prisma.sql`NOT ("Conversation"."status" = 'RESOLVED' AND "Conversation"."lastInboundAt" IS NULL
  AND EXISTS (SELECT 1 FROM "Message" m WHERE m."conversationId" = "Conversation"."id" AND m."accountId" = "Conversation"."accountId" AND m."direction" = 'OUTBOUND' AND m."clientId" LIKE 'bc:%')
  AND NOT EXISTS (SELECT 1 FROM "Message" o WHERE o."conversationId" = "Conversation"."id" AND o."accountId" = "Conversation"."accountId" AND o."direction" = 'OUTBOUND' AND o."type" <> 'NOTE' AND (o."clientId" IS NULL OR o."clientId" NOT LIKE 'bc:%')))`;
