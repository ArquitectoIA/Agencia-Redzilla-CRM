/** Una señal sin renovar caduca a los 45 s (la pantalla la renueva cada 20 s mientras el chat está abierto). */
export const PRESENCE_TTL_MS = 45_000;
/** «Está escribiendo» se apaga solo a los 6 s sin nuevas teclas. */
export const TYPING_TTL_MS = 6_000;

interface Entry {
  conversationId: string;
  seenAt: number;
  typingAt: number | null;
}

/**
 * Quién está viendo y quién está escribiendo cada conversación. Vive en memoria: es una señal para que dos personas no se
 * pisen, no un dato que haya que guardar; si el servidor se reinicia, las pantallas la renuevan en segundos.
 * Una persona ve una conversación a la vez por cuenta.
 */
export class ConversationPresence {
  private readonly byAccount = new Map<string, Map<string, Entry>>();

  /** Marca que esta persona está viendo la conversación (y si escribe). Devuelve las conversaciones cuya lista cambió. */
  focus(accountId: string, conversationId: string, userId: string, typing: boolean, now = Date.now()): string[] {
    const users = this.byAccount.get(accountId) ?? new Map<string, Entry>();
    this.byAccount.set(accountId, users);
    const before = users.get(userId);
    users.set(userId, { conversationId, seenAt: now, typingAt: typing ? now : null });
    return before && before.conversationId !== conversationId ? [before.conversationId, conversationId] : [conversationId];
  }

  /** La persona dejó de ver (cerró el chat o se desconectó). Devuelve la conversación que dejó, si estaba en una. */
  leave(accountId: string, userId: string): string[] {
    const users = this.byAccount.get(accountId);
    const entry = users?.get(userId);
    if (!users || !entry) return [];
    users.delete(userId);
    return [entry.conversationId];
  }

  viewers(accountId: string, conversationId: string, now = Date.now()): { userId: string; typing: boolean }[] {
    const out: { userId: string; typing: boolean }[] = [];
    for (const [userId, e] of this.byAccount.get(accountId) ?? []) {
      if (e.conversationId !== conversationId || now - e.seenAt > PRESENCE_TTL_MS) continue;
      out.push({ userId, typing: e.typingAt !== null && now - e.typingAt <= TYPING_TTL_MS });
    }
    return out;
  }
}
