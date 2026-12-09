import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IDENTITY_MERGING, type IdentityMergingEvent } from '../identity/identity.service.js';
import type { TagSource } from '../../generated/prisma/client.js';

/** Catálogo cerrado de etiquetas por cuenta: el agente de IA no inventa nombres. */
@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  list() {
    return this.prisma.tag.findMany({
      where: { accountId: TenantContext.current().accountId },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
  }

  catalog(accountId: string) {
    return this.prisma.tag.findMany({ where: { accountId }, select: { id: true, name: true, category: true } });
  }

  /** De esos ids, los que son etiquetas de la cuenta. */
  async idsInAccount(accountId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    return (await this.prisma.tag.findMany({ where: { accountId, id: { in: ids } }, select: { id: true } })).map((t) => t.id);
  }

  async create(data: { name: string; color?: string; category?: string }) {
    const { accountId } = TenantContext.current();
    const exists = await this.prisma.tag.count({ where: { accountId, name: data.name } });
    if (exists) throw new ConflictException('Ya existe una etiqueta con ese nombre');
    return this.prisma.tag.create({ data: { ...data, accountId } });
  }

  async update(id: string, data: { name?: string; color?: string; category?: string }) {
    await this.ensure(id);
    // Renombrar no puede chocar con otra etiqueta de la cuenta (el nombre es único). El cambio de nombre o color
    // vale para todos los contactos: cada persona apunta a la etiqueta por su id, no copia el nombre.
    if (data.name) {
      const { accountId } = TenantContext.current();
      const otra = await this.prisma.tag.count({ where: { accountId, name: data.name, NOT: { id } } });
      if (otra) throw new ConflictException('Ya existe una etiqueta con ese nombre');
    }
    return this.prisma.tag.update({ where: { id }, data });
  }

  async remove(id: string) {
    await this.ensure(id);
    await this.prisma.tag.delete({ where: { id } });
  }

  /** Pone una etiqueta a una persona (manual o por IA, con su confianza). */
  async tagPerson(accountId: string, personId: string, tagId: string, source: TagSource, opts: { confidence?: number; userId?: string } = {}) {
    const tag = await this.prisma.tag.findFirst({ where: { id: tagId, accountId } });
    if (!tag) throw new NotFoundException('Etiqueta no encontrada');
    const created = await this.prisma.personTag.createMany({
      data: [{ accountId, personId, tagId, source, confidence: opts.confidence, addedById: opts.userId }],
      skipDuplicates: true,
    });
    if (created.count) {
      await this.events.publish(accountId, 'lead.tagged', { personId, tagId, tag: tag.name, source, by: opts.userId ?? 'ai' });
    }
    return tag;
  }

  async tagPersonByNames(accountId: string, personId: string, names: string[], confidence?: number) {
    if (!names.length) return [];
    const tags = await this.prisma.tag.findMany({ where: { accountId, name: { in: names } } });
    for (const t of tags) await this.tagPerson(accountId, personId, t.id, 'AI', { confidence });
    return tags;
  }

  async untagPerson(personId: string, tagId: string) {
    const { accountId } = TenantContext.current();
    await this.prisma.personTag.deleteMany({ where: { accountId, personId, tagId } });
  }

  private async ensure(id: string) {
    const exists = await this.prisma.tag.count({ where: { id, accountId: TenantContext.current().accountId } });
    if (!exists) throw new NotFoundException('Etiqueta no encontrada');
  }

  @OnEvent(IDENTITY_MERGING, { promisify: true })
  async onMerge(e: IdentityMergingEvent) {
    const tags = await this.prisma.personTag.findMany({ where: { personId: e.absorbedId } });
    await this.prisma.personTag.createMany({
      data: tags.map((t) => ({ ...t, personId: e.keepId })),
      skipDuplicates: true,
    });
    await this.prisma.personTag.deleteMany({ where: { personId: e.absorbedId } });
  }
}
