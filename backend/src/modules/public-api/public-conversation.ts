/** Forma mínima de lo que se lee de una conversación; acepta el modelo completo sin depender de él. */
export interface ConversationSource {
  id: string;
  personId: string;
  assigneeId: string | null;
  status: string;
  lastMessageAt: Date;
  lastInboundAt: Date | null;
  createdAt: Date;
  channel: { type: string };
}

export interface PublicConversation {
  id: string;
  personId: string;
  assigneeId: string | null;
  channelType: string;
  status: string;
  lastMessageAt: Date;
  lastInboundAt: Date | null;
  createdAt: Date;
}

/**
 * Contrato estable de /v1/conversations: el estado de la conversación; sus mensajes se leen en
 * `/v1/conversations/:id/messages`. Se arma campo por campo a propósito: vista previa, resumen de IA,
 * referral, SLA y datos del canal no llegan a la API sin decidirlo.
 */
export function toPublicConversation(c: ConversationSource): PublicConversation {
  return {
    id: c.id,
    personId: c.personId,
    assigneeId: c.assigneeId,
    channelType: c.channel.type,
    status: c.status,
    lastMessageAt: c.lastMessageAt,
    lastInboundAt: c.lastInboundAt,
    createdAt: c.createdAt,
  };
}
