import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

/** Eventos que la UI escucha en tiempo real. */
export type RealtimeEvent =
  | 'message.created'
  | 'message.updated'
  | 'message.reaction'
  | 'conversation.presence'
  | 'conversation.updated'
  | 'conversation.deleted'
  | 'conversation.assigned'
  | 'opportunity.updated'
  | 'task.updated'
  | 'presence.updated'
  | 'broadcast.updated'
  | 'notification'
  /** Llamada de WhatsApp que entra: solo a las personas que deben contestarla. */
  | 'call.incoming'
  /** Cambio de una llamada (contestada, rechazada, terminada…): a toda la cuenta. */
  | 'call.updated';

@Injectable()
export class RealtimeService {
  private server?: Server;

  attach(server: Server) {
    this.server = server;
  }

  toAccount(accountId: string, event: RealtimeEvent, data: unknown) {
    this.server?.to(`account:${accountId}`).emit(event, data);
  }

  /** ¿Tiene la persona al menos una pestaña conectada ahora mismo? */
  async estaConectado(userId: string): Promise<boolean> {
    if (!this.server) return false;
    return (await this.server.in(`user:${userId}`).fetchSockets()).length > 0;
  }

  toUser(userId: string, event: RealtimeEvent, data: unknown) {
    this.server?.to(`user:${userId}`).emit(event, data);
  }
}
