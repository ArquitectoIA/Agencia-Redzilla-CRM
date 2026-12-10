import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

export interface StarredMessage {
  id: string;
  conversationId: string;
  channelName: string;
  /** `IN`: lo escribió el cliente · `OUT`: lo escribió el equipo o la IA */
  direction: 'IN' | 'OUT';
  type: string;
  body: string | null;
  at: Date;
  starredAt: Date;
}

/** Tope de destacados que se muestran por persona. */
const MAX = 200;

/**
 * «Mensajes destacados»: el equipo marca un mensaje importante de un chat (un precio acordado, una dirección, una promesa) y
 * queda guardado en una sección de la hoja de vida, sin tener que buscarlo entre cientos de mensajes.
 */
@Injectable()
export class ContactsStarredService {
  constructor(private readonly prisma: PrismaService) {}

  async forPerson(personId: string): Promise<StarredMessage[]> {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.message.findMany({
      where: { accountId, starredAt: { not: null }, conversation: { personId } },
      orderBy: { starredAt: 'desc' },
      take: MAX,
      select: { id: true, conversationId: true, direction: true, type: true, body: true, createdAt: true, starredAt: true, conversation: { select: { channel: { select: { name: true } } } } },
    });
    return rows.map((m) => ({ id: m.id, conversationId: m.conversationId, channelName: m.conversation.channel.name, direction: m.direction === 'INBOUND' ? 'IN' : 'OUT', type: m.type, body: m.body, at: m.createdAt, starredAt: m.starredAt as Date }));
  }

  /** Destaca o quita el destacado de un mensaje. Cualquiera que no sea observador, en una conversación que puede ver. */
  async set(conversationId: string, messageId: string, starred: boolean): Promise<{ id: string; starred: boolean }> {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede destacar mensajes');
    const message = await this.prisma.message.findFirst({ where: { id: messageId, conversationId, accountId: scope.accountId }, select: { id: true } });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    await this.prisma.message.update({ where: { id: messageId }, data: starred ? { starredAt: new Date(), starredById: scope.userId } : { starredAt: null, starredById: null } });
    return { id: messageId, starred };
  }
}
