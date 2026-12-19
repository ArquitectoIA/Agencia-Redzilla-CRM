import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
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
import { Public } from '../../common/decorators/auth.decorators.js';
import { estaBloqueada } from '../../modules/tenancy/cuenta-bloqueada.js';
import { operadorEntroConMotivo } from '../../modules/audit/entrada-de-operador.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from './realtime.service.js';
import { ConversationPresence } from './conversation-presence.js';

/** Evento interno: se cerró un socket de una persona en una cuenta (puede tener otros abiertos). */
export const USUARIO_DESCONECTADO = 'realtime.usuario-desconectado';

/** Cada cuánto un socket de operador comprueba que su permiso de entrada sigue vigente. */
export const REVISION_DE_ENTRADA_MS = 5 * 60 * 1000;

/**
 * Socket.IO autenticado con el access token. Cada socket entra a la sala de su
 * usuario y a la de la cuenta activa (verificando la membresía).
 */
// @Public(): el guardia global de HTTP no aplica a los mensajes del socket; aquí el socket se autentica al conectar
// (token + membresía) y cada manejador exige que `client.data` ya tenga usuario y cuenta.
@Public()
@WebSocketGateway({ path: '/socket.io', cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly presence = new ConversationPresence();

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly emitter: EventEmitter2,
  ) {}

  afterInit(server: Server) {
    this.realtime.attach(server);
  }

  /** El navegador puede avisar algo apenas conecta: la autenticación queda guardada para que los avisos la esperen. */
  handleConnection(client: Socket) {
    client.data.ready = this.authenticate(client);
    return client.data.ready as Promise<void>;
  }

  private async authenticate(client: Socket) {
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
        // A4 · Cuenta bloqueada por falta de pago: no recibe mensajes ni presencia en vivo (el administrador de plataforma, sí).
        if (member && !user.isPlatformAdmin && (await estaBloqueada(this.prisma, accountId))) throw new Error('cuenta bloqueada');
        // G3 · El operador que no es miembro activo recibe lo de una cuenta en vivo solo si anotó el motivo de entrar (igual que AccountGuard).
        const porOperador = user.isPlatformAdmin && !member?.isActive;
        const permitido = porOperador ? await operadorEntroConMotivo(this.prisma, user.id, accountId) : !!member;
        if (permitido) {
          await client.join(`account:${accountId}`);
          client.data.accountId = accountId;
          if (porOperador) this.vigilarEntradaDelOperador(client, user.id, accountId);
          // Quien entra como operador no figura «en línea» en una membresía que no está activa.
          if (member && !porOperador) {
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

  /**
   * G3 · El permiso de entrar vale 8 horas: un socket que sigue abierto lo vuelve a comprobar cada pocos minutos y, si ya no vale, sale de la
   * cuenta y se corta. Sin esto el tiempo real seguiría llegando después de que las rutas ya cerraron.
   */
  private vigilarEntradaDelOperador(client: Socket, userId: string, accountId: string) {
    const revisar = async () => {
      const vigente = await operadorEntroConMotivo(this.prisma, userId, accountId).catch(() => true);
      if (vigente) return;
      // Se corta el socket tal cual: handleDisconnect limpia la presencia y avisa la salida, y sale de la sala solo.
      client.disconnect(true);
    };
    // El navegador pudo cerrarse mientras se comprobaba el permiso: no se deja un reloj para un socket muerto.
    if (client.disconnected) return;
    const reloj = setInterval(() => void revisar(), REVISION_DE_ENTRADA_MS);
    reloj.unref?.();
    client.data.vigilancia = reloj;
  }

  async handleDisconnect(client: Socket) {
    if (client.data?.vigilancia) clearInterval(client.data.vigilancia as NodeJS.Timeout);
    const { userId, accountId } = client.data ?? {};
    if (!userId || !accountId) return;
    // Cada cierre se avisa dentro del servidor (p. ej. llamadas): quien escucha decide si la persona de verdad se fue de esta cuenta.
    this.emitter.emit(USUARIO_DESCONECTADO, { accountId, userId });
    const sockets = await client.nsp.in(`user:${userId}`).fetchSockets();
    if (sockets.length > 0) return;
    this.publishPresence(accountId, this.presence.leave(accountId, userId));
    // Desconectarse no libera conversaciones (regla del PDF): solo cambia la presencia.
    await this.prisma.membership
      .update({ where: { accountId_userId: { accountId, userId } }, data: { presence: 'OFFLINE', lastSeenAt: new Date() } })
      .catch(() => undefined);
    this.realtime.toAccount(accountId, 'presence.updated', { userId, presence: 'OFFLINE' });
  }

  /**
   * La pantalla avisa qué conversación está viendo (`conversationId: null` si ya no) y si la persona está escribiendo. Se
   * renueva cada pocos segundos; a todo el equipo de la cuenta le llega la lista de quién la está viendo.
   */
  @SubscribeMessage('conversation.focus')
  async focusConversation(@ConnectedSocket() client: Socket, @MessageBody() body: { conversationId: string | null; typing?: boolean }) {
    await client.data?.ready;
    const { userId, accountId } = client.data ?? {};
    if (!userId || !accountId) return;
    const afectadas =
      body && typeof body.conversationId === 'string' && body.conversationId.length <= 64
        ? this.presence.focus(accountId, body.conversationId, userId, body.typing === true)
        : this.presence.leave(accountId, userId);
    this.publishPresence(accountId, afectadas);
  }

  private publishPresence(accountId: string, conversationIds: string[]) {
    for (const conversationId of conversationIds) {
      this.realtime.toAccount(accountId, 'conversation.presence', { conversationId, viewers: this.presence.viewers(accountId, conversationId) });
    }
  }

  @SubscribeMessage('conversation.join')
  async joinConversation(@ConnectedSocket() client: Socket, @MessageBody() conversationId: string) {
    if (typeof conversationId === 'string') await client.join(`conversation:${conversationId}`);
  }
}
