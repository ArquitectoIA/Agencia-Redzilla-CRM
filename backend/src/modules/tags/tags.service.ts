import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IDENTITY_MERGING, type IdentityMergingEvent } from '../identity/identity.service.js';
import type { TagSource } from '../../generated/prisma/client.js';
import { randomBytes } from 'node:crypto';
import { AuditService, type AuditOrigin } from '../audit/audit.service.js';
import { esDeFabrica, PROPIA_PREFIX, SYSTEM_TAG_CATEGORY, SYSTEM_TAGS } from './system-tags.js';

/** Catálogo cerrado de etiquetas por cuenta: el agente de IA no inventa nombres. */
@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly audit?: AuditService,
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

  /** Personas que recibieron la etiqueta desde esa fecha, de la más antigua a la más nueva. Sirve a las secuencias, que no ven las cargas en lote. */
  async personIdsTaggedSince(accountId: string, tagId: string, since: Date, take: number): Promise<{ personId: string; createdAt: Date }[]> {
    return this.prisma.personTag.findMany({ where: { accountId, tagId, createdAt: { gte: since } }, orderBy: { createdAt: 'asc' }, take, select: { personId: true, createdAt: true } });
  }

  /** `system: true` crea una etiqueta del sistema propia: va al grupo «Del sistema» y la IA la ve en su catálogo. */
  async create(data: { name: string; color?: string; category?: string; system?: boolean }) {
    const { accountId } = TenantContext.current();
    const exists = await this.prisma.tag.count({ where: { accountId, name: data.name } });
    if (exists) throw new ConflictException('Ya existe una etiqueta con ese nombre');
    const { system, ...resto } = data;
    const delSistema = system ? { category: SYSTEM_TAG_CATEGORY, systemKey: PROPIA_PREFIX + randomBytes(8).toString('hex') } : {};
    return this.prisma.tag.create({ data: { ...resto, ...delSistema, accountId } });
  }

  async update(id: string, data: { name?: string; color?: string; category?: string }) {
    const tag = await this.ensure(id);
    // En las del sistema solo se cambian nombre y color: la categoría es de fábrica.
    const cambios = tag.systemKey ? { ...(data.name !== undefined && { name: data.name }), ...(data.color !== undefined && { color: data.color }) } : data;
    // Renombrar no puede chocar con otra etiqueta de la cuenta (el nombre es único). El cambio de nombre o color
    // vale para todos los contactos: cada persona apunta a la etiqueta por su id, no copia el nombre.
    if (data.name) {
      const { accountId } = TenantContext.current();
      const otra = await this.prisma.tag.count({ where: { accountId, name: data.name, NOT: { id } } });
      if (otra) throw new ConflictException('Ya existe una etiqueta con ese nombre');
    }
    return this.prisma.tag.update({ where: { id }, data: cambios });
  }

  async remove(id: string) {
    const tag = await this.ensure(id);
    if (esDeFabrica(tag.systemKey)) throw new ConflictException('Las etiquetas del sistema no se pueden borrar');
    await this.prisma.tag.delete({ where: { id } });
  }

  /** Devuelve a una etiqueta del sistema su nombre de fábrica (el color lo decide la persona). */
  async restore(id: string) {
    const tag = await this.ensure(id);
    const fabrica = SYSTEM_TAGS.find((t) => t.key === tag.systemKey);
    if (!fabrica) throw new BadRequestException('Solo las etiquetas del sistema tienen nombre de fábrica');
    const { accountId } = TenantContext.current();
    const ocupado = await this.prisma.tag.count({ where: { accountId, name: fabrica.name, NOT: { id } } });
    if (ocupado) throw new ConflictException('Otra etiqueta ya usa el nombre original');
    return this.prisma.tag.update({ where: { id }, data: { name: fabrica.name } });
  }

  /** Pone una etiqueta a una persona (manual o por IA, con su confianza). */
  async tagPerson(accountId: string, personId: string, tagId: string, source: TagSource, opts: { confidence?: number; userId?: string; origin?: AuditOrigin } = {}) {
    const tag = await this.prisma.tag.findFirst({ where: { id: tagId, accountId } });
    if (!tag) throw new NotFoundException('Etiqueta no encontrada');
    const created = await this.prisma.personTag.createMany({
      data: [{ accountId, personId, tagId, source, confidence: opts.confidence, addedById: opts.userId }],
      skipDuplicates: true,
    });
    if (created.count) {
      await this.events.publish(accountId, 'lead.tagged', { personId, tagId, tag: tag.name, source, by: opts.userId ?? 'ai' });
      // Quien no tiene sesión (la IA, un flujo) lo deja anotado aquí; la persona lo anota en su controlador.
      if (opts.origin) await this.audit?.logFor(accountId, null, 'person.tag.added', 'Person', personId, { tag: tag.name }, opts.origin);
    }
    return tag;
  }

  async tagPersonByNames(accountId: string, personId: string, names: string[], confidence?: number, origin?: AuditOrigin) {
    if (!names.length) return [];
    const tags = await this.prisma.tag.findMany({ where: { accountId, name: { in: names } } });
    for (const t of tags) await this.tagPerson(accountId, personId, t.id, 'AI', { confidence, origin });
    return tags;
  }

  /** Quita la etiqueta de la persona; devuelve el nombre de la etiqueta quitada (para dejarlo anotado), o `null` si no la tenía. */
  async untagPerson(personId: string, tagId: string): Promise<string | null> {
    const { accountId } = TenantContext.current();
    const tag = await this.prisma.tag.findFirst({ where: { id: tagId, accountId }, select: { name: true } });
    const { count } = await this.prisma.personTag.deleteMany({ where: { accountId, personId, tagId } });
    return count ? (tag?.name ?? null) : null;
  }

  private async ensure(id: string) {
    const tag = await this.prisma.tag.findFirst({ where: { id, accountId: TenantContext.current().accountId } });
    if (!tag) throw new NotFoundException('Etiqueta no encontrada');
    return tag;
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
