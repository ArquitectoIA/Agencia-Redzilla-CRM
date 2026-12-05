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
  | 'notification';

@Injectable()
export class RealtimeService {
  private server?: Server;

  attach(server: Server) {
    this.server = server;
  }

  toAccount(accountId: string, event: RealtimeEvent, data: unknown) {
    this.server?.to(`account:${accountId}`).emit(event, data);
  }

  toUser(userId: string, event: RealtimeEvent, data: unknown) {
    this.server?.to(`user:${userId}`).emit(event, data);
  }
}
