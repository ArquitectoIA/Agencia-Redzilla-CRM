import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { env } from '../../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from './realtime.service.js';

/**
 * Socket.IO autenticado con el access token. Cada socket entra a la sala de su
 * usuario y a la de la cuenta activa (verificando la membresía).
 */
@WebSocketGateway({ path: '/socket.io', cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(server: Server) {
    this.realtime.attach(server);
  }

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token as string | undefined;
      const accountId = client.handshake.auth?.accountId as string | undefined;
      if (!token) throw new Error('sin token');
      const { sub } = await this.jwt.verifyAsync<{ sub: string }>(token, { secret: env().JWT_ACCESS_SECRET });
      const user = await this.prisma.user.findUnique({ where: { id: sub }, select: { id: true, isPlatformAdmin: true } });
      if (!user) throw new Error('usuario no existe');
      client.data.userId = user.id;
      await client.join(`user:${user.id}`);

      if (accountId) {
        const member = await this.prisma.membership.findUnique({
          where: { accountId_userId: { accountId, userId: user.id } },
        });
        if (member || user.isPlatformAdmin) {
          await client.join(`account:${accountId}`);
          client.data.accountId = accountId;
          if (member) {
            await this.prisma.membership.update({
              where: { id: member.id },
              data: { presence: 'ONLINE', lastSeenAt: new Date() },
            });
            this.realtime.toAccount(accountId, 'presence.updated', { userId: user.id, presence: 'ONLINE' });
          }
        }
      }
    } catch (err) {
      this.logger.debug(`Socket rechazado: ${(err as Error).message}`);
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket) {
    const { userId, accountId } = client.data ?? {};
    if (!userId || !accountId) return;
    const sockets = await client.nsp.in(`user:${userId}`).fetchSockets();
    if (sockets.length > 0) return;
    // Desconectarse no libera conversaciones (regla del PDF): solo cambia la presencia.
    await this.prisma.membership
      .update({ where: { accountId_userId: { accountId, userId } }, data: { presence: 'OFFLINE', lastSeenAt: new Date() } })
      .catch(() => undefined);
    this.realtime.toAccount(accountId, 'presence.updated', { userId, presence: 'OFFLINE' });
  }

  @SubscribeMessage('conversation.join')
  async joinConversation(@ConnectedSocket() client: Socket, @MessageBody() conversationId: string) {
    if (typeof conversationId === 'string') await client.join(`conversation:${conversationId}`);
  }
}
