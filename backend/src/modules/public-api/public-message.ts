/** Forma mínima de lo que se lee de un mensaje; acepta el modelo completo sin depender de él. */
export interface MessageSource {
  id: string;
  direction: string;
  senderType: string;
  senderUserId: string | null;
  type: string;
  body: string | null;
  status: string;
  createdAt: Date;
}

export interface PublicMessage {
  id: string;
  direction: string;
  senderType: string;
  senderUserId: string | null;
  type: string;
  body: string | null;
  status: string;
  createdAt: Date;
}

/**
 * Contrato estable de /v1/conversations/:id/messages: lo que se dijeron el cliente, el equipo y el agente.
 * Solo el texto: enlaces de archivos, ubicación y botones, adjuntos, reacciones, plantilla, id del canal,
 * error y modelo de IA no llegan a la API sin decidirlo. Las notas internas ni siquiera se consultan.
 */
export function toPublicMessage(m: MessageSource): PublicMessage {
  return {
    id: m.id,
    direction: m.direction,
    senderType: m.senderType,
    senderUserId: m.senderUserId,
    type: m.type,
    body: m.body,
    status: m.status,
    createdAt: m.createdAt,
  };
}
