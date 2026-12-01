import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { ChannelConnection, ChannelType, Prisma } from '../../generated/prisma/client.js';
import { CHANNEL_ADAPTERS, type ChannelAdapter, type OutboundMessage, type OutboundTarget, type SendResult } from './channel-adapter.js';

export interface CreateChannelInput {
  type: ChannelType;
  name: string;
  externalId?: string;
  displayIdentifier?: string;
  accessToken?: string;
  wabaId?: string;
  /** Canal de prueba: no llama a Meta, sirve para el simulador. */
  simulated?: boolean;
}

@Injectable()
export class ChannelsService {
  private readonly adapters: Map<ChannelType, ChannelAdapter>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    @Inject(CHANNEL_ADAPTERS) adapters: ChannelAdapter[],
  ) {
    this.adapters = new Map(adapters.map((a) => [a.type, a]));
  }

  adapter(type: ChannelType): ChannelAdapter {
    const a = this.adapters.get(type);
    if (!a) throw new BadRequestException(`Canal ${type} no soportado`);
    return a;
  }

  async list() {
    const channels = await this.prisma.channelConnection.findMany({
      where: { accountId: TenantContext.current().accountId },
      orderBy: { createdAt: 'asc' },
    });
    return channels.map((c) => this.toPublic(c));
  }

  async create(input: CreateChannelInput) {
    const { accountId } = TenantContext.current();
    if (input.type === 'WHATSAPP' && !input.simulated && (!input.externalId || !input.accessToken)) {
      throw new BadRequestException('Para WhatsApp se necesita el phone_number_id y el token de acceso');
    }
    const credentials =
      input.accessToken ? this.crypto.encrypt(JSON.stringify({ accessToken: input.accessToken, wabaId: input.wabaId })) : null;
    const channel = await this.prisma.channelConnection.create({
      data: {
        accountId,
        type: input.type,
        name: input.name,
        externalId: input.externalId ?? `${input.type.toLowerCase()}_${randomUUID()}`,
        displayIdentifier: input.displayIdentifier,
        credentials,
        settings: { simulated: Boolean(input.simulated) } as Prisma.InputJsonValue,
      },
    });
    await this.audit.log('channel.created', 'ChannelConnection', channel.id, { type: input.type, name: input.name });
    return this.toPublic(channel);
  }

  async update(id: string, data: { name?: string; displayIdentifier?: string; accessToken?: string; status?: 'CONNECTED' | 'DISCONNECTED' }) {
    const { accountId } = TenantContext.current();
    const ch = await this.prisma.channelConnection.findFirst({ where: { id, accountId } });
    if (!ch) throw new NotFoundException('Canal no encontrado');
    const updated = await this.prisma.channelConnection.update({
      where: { id },
      data: {
        name: data.name,
        displayIdentifier: data.displayIdentifier,
        status: data.status,
        credentials: data.accessToken ? this.crypto.encrypt(JSON.stringify({ accessToken: data.accessToken })) : undefined,
      },
    });
    return this.toPublic(updated);
  }

  // ───────────── API para otros módulos ─────────────

  findById(accountId: string, id: string) {
    return this.prisma.channelConnection.findFirst({ where: { id, accountId } });
  }

  /** Canales por externalId (para enrutar webhooks entrantes a su cuenta). */
  async mapByExternalIds(type: ChannelType, externalIds: string[]) {
    const channels = await this.prisma.channelConnection.findMany({ where: { type, externalId: { in: externalIds } } });
    return new Map(channels.map((c) => [c.externalId, { accountId: c.accountId, channelId: c.id }]));
  }

  async send(channel: ChannelConnection, target: OutboundTarget, message: OutboundMessage): Promise<SendResult> {
    const settings = (channel.settings ?? {}) as { simulated?: boolean };
    if (settings.simulated) return { externalId: `sim_${randomUUID()}` };
    return this.adapter(channel.type).send(channel, target, message);
  }

  touch(channelId: string) {
    return this.prisma.channelConnection.update({ where: { id: channelId }, data: { lastMessageAt: new Date() } });
  }

  private toPublic(c: ChannelConnection) {
    const { credentials, ...rest } = c;
    return { ...rest, hasCredentials: Boolean(credentials), hasServiceWindow: this.adapters.get(c.type)?.hasServiceWindow ?? true };
  }
}
