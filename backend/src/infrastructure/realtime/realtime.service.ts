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

  /** ¿Tiene la persona al menos una pestaña conectada ahora mismo EN ESA CUENTA? (una pestaña de otra cuenta no cuenta). */
  async estaConectado(userId: string, accountId: string): Promise<boolean> {
    return (await this.socketsEnCuenta(userId, accountId)).length > 0;
  }

  /** Avisa a la persona solo en sus pestañas de esa cuenta: lo de una cuenta nunca llega a una pestaña abierta en otra. */
  async toUserEnCuenta(userId: string, accountId: string, event: RealtimeEvent, data: unknown): Promise<void> {
    for (const s of await this.socketsEnCuenta(userId, accountId)) s.emit(event, data);
  }

  private async socketsEnCuenta(userId: string, accountId: string) {
    if (!this.server) return [];
    return (await this.server.in(`user:${userId}`).fetchSockets()).filter((s) => s.rooms.has(`account:${accountId}`));
  }

  toUser(userId: string, event: RealtimeEvent, data: unknown) {
    this.server?.to(`user:${userId}`).emit(event, data);
  }
}
