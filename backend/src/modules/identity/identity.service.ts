import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantContext, isAdvisorScoped, type TenantScope } from '../../common/context/tenant-context.js';
import type { IdentifierType, LinkMethod, PersonGender, PersonSource, PersonStatus, Prisma } from '../../generated/prisma/client.js';
import { chunk } from '../../common/chunk.js';
import { classifyImportedPhone, normalizePhone } from './phone.js';
import { personWhere, type PersonFilter } from './person-filter.js';
import { randomUUID } from 'node:crypto';
import { PlanLimitsService } from '../plan-limits/plan-limits.service.js';

export interface IdentifierInput {
  type: IdentifierType;
  value: string;
  scope?: string;
  method?: LinkMethod;
}

export interface ResolvedPerson {
  personId: string;
  created: boolean;
}

/** Aviso de Meta de que una persona cambió de número o de identificador de usuario (BSUID). */
export interface IdentityChange {
  kind: 'number' | 'userId';
  /** Id del mensaje de sistema de Meta: sirve para el registro; la idempotencia sale del estado guardado. */
  externalEventId: string;
  previousPhone?: string;
  newPhone?: string;
  previousBsuid?: string;
  newBsuid?: string;
  /** Alcance del BSUID: el mismo con el que se guardó (hoy el id de la cuenta de WhatsApp Business). Obligatorio. */
  scope: string;
  /**
   * Cuándo ocurrió el cambio según Meta (la hora del mensaje de sistema). Es obligatoria: sin ella no se pueden
   * descartar avisos viejos reenviados fuera de orden. Una hora futura se recorta al momento actual.
   */
  occurredAt: Date;
}

export interface ApplyChangeResult {
  /** `Unmatched`: no se pudo ubicar a la persona (p. ej. llegó antes el aviso posterior); quien llama debe reintentar. */
  result: 'Applied' | 'Suggested' | 'NoOp' | 'Unmatched';
  personId?: string;
}

/** Cuántas personas nuevas se crean por grupo en una carga, y cuántos saltos de fusión se siguen como máximo. */
const IMPORT_CREATE_BATCH = 500;
const MERGE_CHAIN_LIMIT = 5;

export interface ImportContactRow {
  /** Número con el que quien llama reconoce la fila; si falta, su posición (desde 1). */
  row?: number;
  phone?: string | null;
  name?: string;
}
export type ImportRejection = 'NO_PHONE' | 'DUPLICATE' | 'NOT_LOADED';
export interface ImportContactResult {
  row: number;
  personId?: string;
  created: boolean;
  /** Solo en las rechazadas (sin `personId`). */
  reason?: ImportRejection;
}

/** Evento síncrono que cada módulo escucha para mover sus filas al fusionar personas. */
export const IDENTITY_MERGING = 'identity.merging';
export interface IdentityMergingEvent {
  accountId: string;
  keepId: string;
  absorbedId: string;
}

export type CanalDeContacto = 'WHATSAPP' | 'INSTAGRAM' | 'MESSENGER' | 'TIKTOK' | 'TELEGRAM' | 'WEBCHAT';

/** De lo más propio a lo más general: un teléfono solo dice WhatsApp si no llegó por una red. */
const CANALES: [string, CanalDeContacto][] = [['IGSID', 'INSTAGRAM'], ['PSID', 'MESSENGER'], ['TIKTOK_ID', 'TIKTOK'], ['TELEGRAM_ID', 'TELEGRAM'], ['BSUID', 'WHATSAPP'], ['PHONE', 'WHATSAPP'], ['VISIT_ID', 'WEBCHAT']];
const canalDe = (tipos: string[]) => CANALES.find(([tipo]) => tipos.includes(tipo))?.[1] ?? null;

@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly emitter: EventEmitter2,
    private readonly audit: AuditService,
    // A5: opcional para las pruebas que arman el servicio a mano; Nest siempre lo inyecta.
    private readonly limits?: PlanLimitsService,
  ) {}

  private normalize(input: IdentifierInput): IdentifierInput | null {
    if (input.type === 'PHONE') {
      const value = normalizePhone(input.value);
      return value ? { ...input, value, scope: '' } : null;
    }
    if (input.type === 'EMAIL') return { ...input, value: input.value.trim().toLowerCase(), scope: '' };
    return { ...input, value: input.value.trim(), scope: input.scope ?? '' };
  }

  /**
   * Regla 1 del PDF (unión automática y exacta): mismo teléfono, BSUID, IGSID, PSID…
   * Devuelve la persona existente o crea una nueva. Nunca une por nombre.
   */
  async resolvePerson(accountId: string, rawIdentifiers: IdentifierInput[], profile: { name?: string; source?: PersonSource | null; /** A5: alta pedida por una persona o la API (no un mensaje que llega): se revisa el tope de contactos solo si la persona es nueva. */ conTope?: boolean } = {}, retries = 2): Promise<ResolvedPerson> {
    const identifiers = rawIdentifiers.map((i) => this.normalize(i)).filter((i): i is IdentifierInput => !!i);
    if (!identifiers.length) throw new BadRequestException('Se necesita al menos un identificador válido');

    const matches = await this.prisma.personIdentifier.findMany({
      where: {
        accountId,
        OR: identifiers.map((i) => ({ type: i.type, value: i.value, scope: i.scope ?? '' })),
      },
      select: { personId: true },
    });
    const personIds = [...new Set(matches.map((m) => m.personId))];

    if (personIds.length === 0) {
      // Un mensaje que llega siempre crea su contacto (si no, se pierde la conversación); el tope solo frena el alta a mano y la API.
      if (profile.conTope) await this.limits?.asegurarCupo(accountId, 'contacts');
      let person;
      try {
        person = await this.prisma.person.create({
          data: {
            accountId,
            name: profile.name,
            source: profile.source ?? undefined,
            identifiers: {
              create: identifiers.map((i) => ({ accountId, type: i.type, value: i.value, scope: i.scope ?? '', method: i.method ?? 'EXACT' })),
            },
          },
        });
      } catch (e) {
        // Otro proceso (un mensaje, una carga, un alta a mano) creó a esa misma persona justo ahora: no se duplica, se busca de nuevo.
        if ((e as { code?: string }).code === 'P2002' && retries > 0) return this.resolvePerson(accountId, rawIdentifiers, profile, retries - 1);
        throw e;
      }
      await this.events.publish(accountId, 'contact.created', {
        personId: person.id,
        identifiers: identifiers.map((i) => ({ type: i.type, value: i.value })),
      });
      void this.limits?.avisarSiToca(accountId, 'contacts');
      return { personId: person.id, created: true };
    }

    const [personId, ...others] = personIds;
    await this.attachIdentifiers(accountId, personId, identifiers);
    if (profile.name) {
      await this.prisma.person.updateMany({ where: { id: personId, name: null }, data: { name: profile.name } });
    }
    // Varias personas comparten identificadores exactos: se propone fusionar, no se fusiona sola.
    for (const candidateId of others) {
      await this.suggestMerge(accountId, personId, candidateId, 'Comparten un identificador exacto');
    }
    return { personId, created: false };
  }

  /**
   * Aviso de Meta de cambio de número (`user_changed_number`) o de usuario (`user_changed_user_id`).
   * Es la misma persona: se añade el identificador nuevo y se retira el anterior (sigue sirviendo para
   * reconocerla, no para escribirle). Si el identificador nuevo ya es de otra persona, o el aviso toca a
   * dos personas, nunca se unen solas: se deja una sugerencia para que una persona decida (regla de unión
   * exacta del PDF, p.20).
   *
   * Es idempotente y tolera desorden: repetir un aviso no cambia nada, y un aviso viejo reenviado después
   * de uno más reciente se descarta (se compara su hora de origen con la hora en que se retiró el
   * identificador nuevo). Con la misma hora (Meta da segundos) gana el primer aviso en llegar.
   *
   * `Unmatched` significa que no se pudo ubicar a la persona (por ejemplo, llegó antes el aviso posterior):
   * quien llama debe reintentar más tarde y no darlo por procesado.
   */
  async applyChange(accountId: string, change: IdentityChange): Promise<ApplyChangeResult> {
    const scope = change.scope;
    // Una hora adelantada (reloj desfasado de Meta) no debe poder bloquear avisos legítimos posteriores.
    const now = new Date();
    const occurredAt = change.occurredAt > now ? now : change.occurredAt;
    const previousPhone = change.previousPhone ? normalizePhone(change.previousPhone) : null;
    const newPhone = change.newPhone ? normalizePhone(change.newPhone) : null;

    const previous: IdentifierInput[] = [];
    if (previousPhone) previous.push({ type: 'PHONE', value: previousPhone, scope: '' });
    if (change.previousBsuid) previous.push({ type: 'BSUID', value: change.previousBsuid.trim(), scope });
    const next: IdentifierInput[] = [];
    if (newPhone) next.push({ type: 'PHONE', value: newPhone, scope: '' });
    if (change.newBsuid) next.push({ type: 'BSUID', value: change.newBsuid.trim(), scope });
    if (!next.length) return { result: 'NoOp' };

    const sameAs = (i: IdentifierInput) => ({ type: i.type, value: i.value, scope: i.scope ?? '' });

    // Se ubica a la persona por lo que ya conocemos de ella. El teléfono nuevo no sirve para ubicarla:
    // podría ser de otra persona.
    const locators = [...previous, ...next.filter((i) => i.type === 'BSUID')];
    if (!locators.length) return { result: 'Unmatched' };
    const matches = await this.prisma.personIdentifier.findMany({
      where: { accountId, OR: locators.map(sameAs) },
      select: { personId: true },
    });
    const personIds = [...new Set(matches.map((m) => m.personId))].sort();
    if (!personIds.length) return { result: 'Unmatched' };
    const [personId, ...others] = personIds as [string, ...string[]];
    if (others.length) {
      // El aviso toca a dos personas distintas: no se decide solo, siempre el mismo resultado.
      for (const otherId of others) {
        await this.suggestMerge(accountId, personId, otherId, 'Aviso de Meta: el identificador anterior y el nuevo apuntan a personas distintas');
      }
      return { result: 'Suggested', personId };
    }

    const conflict = async () => {
      const owners = await this.prisma.personIdentifier.findMany({
        where: { accountId, OR: next.map(sameAs) },
        select: { personId: true },
      });
      return owners.find((o) => o.personId !== personId)?.personId;
    };
    const suggestConflict = async (ownerId: string): Promise<ApplyChangeResult> => {
      await this.suggestMerge(accountId, personId, ownerId, 'Cambio de número o de usuario: el identificador nuevo ya pertenece a otra persona');
      return { result: 'Suggested', personId };
    };

    const owner = await conflict();
    if (owner) return suggestConflict(owner);

    // Aviso viejo reenviado fuera de orden: el identificador nuevo se retiró después de este aviso.
    const known = await this.prisma.personIdentifier.findMany({ where: { accountId, personId, OR: next.map(sameAs) } });
    if (known.some((i) => i.retiredAt && i.retiredAt >= occurredAt)) return { result: 'NoOp', personId };

    await this.attachIdentifiers(accountId, personId, next);
    // Otro proceso pudo tomar el identificador entre la comprobación y el alta: no se retira nada.
    const raced = await conflict();
    if (raced) {
      // Si solo uno de los identificadores nuevos lo tomó otro proceso, se deshace el alta del otro.
      const added = next.filter((n) => !known.some((k) => k.type === n.type && k.value === n.value && k.scope === (n.scope ?? '')));
      if (added.length) await this.prisma.personIdentifier.deleteMany({ where: { accountId, personId, OR: added.map(sameAs) } });
      return suggestConflict(raced);
    }

    const reactivated = await this.prisma.personIdentifier.updateMany({
      where: { accountId, personId, retiredAt: { lt: occurredAt }, OR: next.map(sameAs) },
      data: { retiredAt: null },
    });
    const toRetire = previous.filter((p) => !next.some((n) => n.type === p.type && n.value === p.value && (n.scope ?? '') === (p.scope ?? '')));
    const retired = toRetire.length
      ? await this.prisma.personIdentifier.updateMany({
          where: { accountId, personId, retiredAt: null, OR: toRetire.map(sameAs) },
          data: { retiredAt: occurredAt },
        })
      : { count: 0 };

    const changed = next.length - known.length > 0 || reactivated.count > 0 || retired.count > 0;
    return changed ? { result: 'Applied', personId } : { result: 'NoOp', personId };
  }

  /**
   * Anota el usuario de WhatsApp (@usuario) de una persona ya reconocida, solo para enseñarlo. Nunca entra en
   * `resolvePerson`: un usuario puede cambiar o pasar a otra persona, así que no sirve para reconocer ni unir a nadie.
   * Si la persona cambió de usuario, el anterior se retira (deja de mostrarse). Si ese usuario figuraba en otra persona
   * (lo dejó libre y ahora lo tiene esta), se mueve a esta: en WhatsApp un usuario es de una sola persona a la vez.
   * Devuelve false si el texto no tiene el formato de Meta (a-z, 0-9, «.» y «_»; de 3 a 35 caracteres).
   */
  async recordUsername(accountId: string, personId: string, raw: string): Promise<boolean> {
    const username = raw.trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9._]{3,35}$/.test(username)) return false;
    await this.prisma.$transaction(async (tx) => {
      const key = { accountId, type: 'WA_USERNAME' as const, value: username, scope: '' };
      const existing = await tx.personIdentifier.findUnique({ where: { accountId_type_value_scope: key } });
      if (!existing) await tx.personIdentifier.create({ data: { ...key, personId, method: 'EXACT' } });
      else if (existing.personId !== personId || existing.retiredAt) await tx.personIdentifier.update({ where: { id: existing.id }, data: { personId, retiredAt: null } });
      await tx.personIdentifier.updateMany({
        where: { accountId, personId, type: 'WA_USERNAME', retiredAt: null, NOT: { value: username } },
        data: { retiredAt: new Date() },
      });
    });
    return true;
  }

  async attachIdentifiers(accountId: string, personId: string, identifiers: IdentifierInput[]) {
    for (const raw of identifiers) {
      const i = this.normalize(raw);
      if (!i) continue;
      const result = await this.prisma.personIdentifier.createMany({
        data: [{ accountId, personId, type: i.type, value: i.value, scope: i.scope ?? '', method: i.method ?? 'EXACT' }],
        skipDuplicates: true,
      });
      if (result.count > 0) {
        await this.events.publish(accountId, 'identity.linked', { personId, type: i.type, method: i.method ?? 'EXACT' });
      }
    }
  }

  async suggestMerge(accountId: string, personId: string, candidateId: string, reason: string) {
    const exists = await this.prisma.identitySuggestion.count({
      where: {
        accountId,
        status: 'PENDING',
        OR: [
          { personId, candidateId },
          { personId: candidateId, candidateId: personId },
        ],
      },
    });
    if (!exists) await this.prisma.identitySuggestion.create({ data: { accountId, personId, candidateId, reason } });
  }

  /** Fusiona dos personas conservando todo el historial (cada módulo mueve sus filas). */
  async merge(keepId: string, absorbedId: string) {
    const { accountId } = TenantContext.current();
    if (keepId === absorbedId) throw new BadRequestException('Elige dos personas distintas');
    const people = await this.prisma.person.count({ where: { accountId, id: { in: [keepId, absorbedId] } } });
    if (people !== 2) throw new NotFoundException('Persona no encontrada');

    await this.emitter.emitAsync(IDENTITY_MERGING, { accountId, keepId, absorbedId } satisfies IdentityMergingEvent);
    await this.prisma.$transaction(async (tx) => {
      const ids = await tx.personIdentifier.findMany({ where: { personId: absorbedId } });
      for (const id of ids) {
        await tx.personIdentifier.update({ where: { id: id.id }, data: { personId: keepId } }).catch(() => tx.personIdentifier.delete({ where: { id: id.id } }));
      }
      await tx.personNote.updateMany({ where: { personId: absorbedId }, data: { personId: keepId } });
      await tx.personCall.updateMany({ where: { personId: absorbedId }, data: { personId: keepId } });
      await tx.person.update({ where: { id: absorbedId }, data: { mergedIntoId: keepId } });
      await tx.identitySuggestion.updateMany({
        where: { accountId, status: 'PENDING', OR: [{ personId: absorbedId }, { candidateId: absorbedId }] },
        data: { status: 'ACCEPTED', resolvedAt: new Date() },
      });
    });
    await this.events.publish(accountId, 'identity.merged', { personId: keepId, absorbedPersonId: absorbedId });
    await this.audit.log('person.merged', 'Person', keepId, { absorbedId });
    return { personId: keepId };
  }

  async resolveSuggestion(id: string, accept: boolean) {
    const { accountId } = TenantContext.current();
    const s = await this.prisma.identitySuggestion.findFirst({ where: { id, accountId, status: 'PENDING' } });
    if (!s) throw new NotFoundException('Sugerencia no encontrada');
    if (accept) return this.merge(s.personId, s.candidateId);
    await this.prisma.identitySuggestion.update({ where: { id }, data: { status: 'REJECTED', resolvedAt: new Date() } });
    return { personId: s.personId };
  }

  // ───────────── Consultas para audiencias (difusiones) ─────────────

  /**
   * Ids de las personas vigentes (no fusionadas) de la cuenta que cumplen todo lo pedido: alguna de las etiquetas,
   * alguno de los responsables y, si viene `restrictOwnerId`, que sean de ese responsable (el alcance del asesor).
   */
  async findPersonIds(accountId: string, f: { tagIds?: string[]; ownerIds?: string[]; restrictOwnerId?: string }): Promise<string[]> {
    const and: Prisma.PersonWhereInput[] = [];
    if (f.restrictOwnerId) and.push({ ownerId: f.restrictOwnerId });
    if (f.ownerIds?.length) and.push({ ownerId: { in: f.ownerIds } });
    if (f.tagIds?.length) and.push({ tags: { some: { accountId, tagId: { in: f.tagIds } } } });
    const rows = await this.prisma.person.findMany({ where: { accountId, mergedIntoId: null, AND: and }, select: { id: true } });
    return rows.map((r) => r.id);
  }

  /**
   * Por persona: si dio de baja, si está bloqueada y si tiene un identificador de WhatsApp vigente (teléfono o
   * identificador de usuario, no retirado). Las ids que no son de la cuenta o están fusionadas no vuelven.
   */
  async sendability(accountId: string, personIds: string[]): Promise<{ personId: string; optedOut: boolean; blocked: boolean; hasIdentifier: boolean }[]> {
    const out: { personId: string; optedOut: boolean; blocked: boolean; hasIdentifier: boolean }[] = [];
    for (const ids of chunk(personIds, 5000)) {
      const rows = await this.prisma.person.findMany({
        where: { accountId, mergedIntoId: null, id: { in: ids } },
        select: {
          id: true,
          optedOutAt: true,
          blockedAt: true,
          _count: { select: { identifiers: { where: { accountId, retiredAt: null, type: { in: ['PHONE', 'BSUID'] } } } } },
        },
      });
      for (const r of rows) out.push({ personId: r.id, optedOut: !!r.optedOutAt, blocked: !!r.blockedAt, hasIdentifier: r._count.identifiers > 0 });
    }
    return out;
  }

  /** Datos del contacto para los huecos de una plantilla. Solo trae esos dos campos, por lotes. */
  async fieldsFor(accountId: string, personIds: string[]): Promise<{ personId: string; name: string | null; firstName: string | null }[]> {
    const out: { personId: string; name: string | null; firstName: string | null }[] = [];
    for (const ids of chunk(personIds, 5000)) {
      const rows = await this.prisma.person.findMany({ where: { accountId, id: { in: ids } }, select: { id: true, name: true, firstName: true } });
      for (const r of rows) out.push({ personId: r.id, name: r.name, firstName: r.firstName });
    }
    return out;
  }

  /**
   * Carga de contactos desde un archivo (T16). Cada fila pasa por la misma identificación que el resto: la llave es la persona,
   * no el teléfono (los distintos modos de escribir un número son el mismo). Por fila:
   *  - sin teléfono → `NO_PHONE`; teléfono que no se puede leer (letras, «ext 12», decimales…) → `NOT_LOADED`;
   *  - ya salió antes en el archivo → `DUPLICATE` (vale la primera);
   *  - ya es contacto → se usa ese y conserva su responsable; si `restrictOwnerId` (un asesor) y no es suyo → `NOT_LOADED`, el
   *    mismo motivo que un teléfono inválido, para no revelar que existe (M18);
   *  - nuevo → se crea a nombre de `ownerId`.
   * Todos los aceptados reciben la etiqueta `tagId`. Se puede repetir sin crear de más. Todo va acotado por `accountId`.
   * `row` es el número que trae la fila (1, 2, 3… si no lo trae).
   *
   * Va por lotes (una carga trae hasta 5 000 filas): las búsquedas, las altas de personas con su teléfono, la etiqueta y los
   * eventos `contact.created` se hacen por grupos, no fila por fila. Si un grupo choca con otro proceso que creó el mismo
   * teléfono, ese grupo se rehace fila por fila. No emite `lead.tagged` por cada persona: una carga de 5 000 no debe lanzar
   * 5 000 automatizaciones.
   */
  async importContacts(
    accountId: string,
    rows: ImportContactRow[],
    opts: { /** `null`: los contactos nuevos quedan sin asesor. */ ownerId: string | null; tagId: string; /** Otras etiquetas que también reciben todos los de la carga. */ extraTagIds?: string[]; restrictOwnerId?: string; source?: PersonSource; /** Código de país de los números que vienen sin código (por defecto 57). */ country?: string },
  ): Promise<{ results: ImportContactResult[] }> {
    const tagIds = [...new Set([opts.tagId, ...(opts.extraTagIds ?? [])])];
    if ((await this.prisma.tag.findMany({ where: { id: { in: tagIds }, accountId }, select: { id: true } })).length !== tagIds.length) throw new NotFoundException('Etiqueta no encontrada');

    const results: ImportContactResult[] = [];
    const todo: { at: number; phone: string; name?: string }[] = [];
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      const row = r.row ?? i + 1;
      const parsed = classifyImportedPhone(r.phone, opts.country);
      if (parsed.kind === 'empty') return void results.push({ row, created: false, reason: 'NO_PHONE' });
      if (parsed.kind === 'invalid') return void results.push({ row, created: false, reason: 'NOT_LOADED' });
      if (seen.has(parsed.phone)) return void results.push({ row, created: false, reason: 'DUPLICATE' });
      seen.add(parsed.phone);
      results.push({ row, created: false }); // se completa abajo
      todo.push({ at: results.length - 1, phone: parsed.phone, name: r.name?.trim().slice(0, 200) || undefined });
    });

    const found = await this.existingByPhone(accountId, todo.map((t) => t.phone)); // `null`: existe pero no se pudo resolver
    const created = new Set<string>();
    const fresh = todo.filter((t) => !found.has(t.phone));
    const createdPeople: { personId: string; phone: string }[] = [];
    // A5 · La carga entera cabe en el tope o no entra ninguna (así nadie se queda con una carga a medias sin saber cuál).
    if (fresh.length) await this.limits?.asegurarCupo(accountId, 'contacts', fresh.length);
    for (const group of chunk(fresh, IMPORT_CREATE_BATCH)) {
      const made = await this.createPeople(accountId, group, opts.ownerId, opts.source ?? 'IMPORT');
      for (const m of made) {
        found.set(m.phone, { id: m.personId, ownerId: opts.ownerId });
        created.add(m.phone);
        createdPeople.push(m);
      }
      // Los que otro proceso creó a la vez: se buscan de nuevo.
      const raced = group.filter((t) => !found.has(t.phone));
      if (raced.length) for (const [phone, person] of await this.existingByPhone(accountId, raced.map((t) => t.phone))) found.set(phone, person);
    }
    if (createdPeople.length) {
      void this.limits?.avisarSiToca(accountId, 'contacts', createdPeople.length);
      for (const part of chunk(createdPeople, 1000)) {
        await this.events.publishMany(accountId, 'contact.created', part.map((m) => ({ personId: m.personId, identifiers: [{ type: 'PHONE', value: m.phone }] })));
      }
    }

    const visible = (ownerId: string | null) => !opts.restrictOwnerId || ownerId === opts.restrictOwnerId;
    for (const t of todo) {
      const row = results[t.at].row;
      const person = found.get(t.phone);
      results[t.at] = person && visible(person.ownerId) ? { row, personId: person.id, created: created.has(t.phone) } : { row, created: false, reason: 'NOT_LOADED' };
    }

    const personIds = [...new Set(results.flatMap((r) => (r.personId ? [r.personId] : [])))];
    for (const ids of chunk(personIds, 1000)) {
      await this.prisma.personTag.createMany({ data: tagIds.flatMap((tagId) => ids.map((personId) => ({ accountId, personId, tagId, source: 'MANUAL' as const, addedById: opts.ownerId }))), skipDuplicates: true });
    }
    return { results };
  }

  /** Cuáles de estos teléfonos ya son de un contacto de la cuenta (para revisar una carga sin crear nada). */
  async existingPhones(accountId: string, phones: string[]): Promise<Set<string>> {
    return new Set((await this.existingByPhone(accountId, phones)).keys());
  }

  /** Crea un grupo de personas nuevas con su teléfono en una sola transacción. Si choca (P2002), las rehace una por una. */
  private async createPeople(accountId: string, group: { phone: string; name?: string }[], ownerId: string | null, source: PersonSource): Promise<{ personId: string; phone: string }[]> {
    const ids = group.map(() => randomUUID());
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.person.createMany({ data: group.map((t, i) => ({ id: ids[i], accountId, name: t.name, ownerId, source })) });
        await tx.personIdentifier.createMany({ data: group.map((t, i) => ({ accountId, personId: ids[i], type: 'PHONE' as const, value: t.phone, scope: '', method: 'MANUAL' as const })) });
      });
      return group.map((t, i) => ({ personId: ids[i], phone: t.phone }));
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e;
    }
    const made: { personId: string; phone: string }[] = [];
    for (const t of group) {
      try {
        const person = await this.prisma.person.create({
          data: { accountId, name: t.name, ownerId, source, identifiers: { create: [{ accountId, type: 'PHONE', value: t.phone, scope: '', method: 'MANUAL' }] } },
          select: { id: true },
        });
        made.push({ personId: person.id, phone: t.phone });
      } catch (e) {
        if ((e as { code?: string }).code !== 'P2002') throw e; // otro proceso creó ese teléfono justo ahora: se busca después
      }
    }
    return made;
  }

  /** Teléfono → persona vigente (si el contacto fue fusionado, la que quedó al final de la cadena) con su responsable. Solo de la cuenta. */
  private async existingByPhone(accountId: string, phones: string[]): Promise<Map<string, { id: string; ownerId: string | null } | null>> {
    const out = new Map<string, { id: string; ownerId: string | null } | null>();
    for (const values of chunk(phones, 1000)) {
      const rows = await this.prisma.personIdentifier.findMany({
        where: { accountId, type: 'PHONE', scope: '', value: { in: values } },
        select: { value: true, person: { select: { id: true, ownerId: true, mergedIntoId: true } } },
      });
      let current = new Map(rows.map((r) => [r.value, r.person]));
      // Una persona fusionada apunta a la que quedó, que a su vez pudo fusionarse: se sigue la cadena (con tope de saltos).
      for (let hop = 0; hop < MERGE_CHAIN_LIMIT; hop++) {
        const targets = [...new Set([...current.values()].flatMap((p) => (p.mergedIntoId ? [p.mergedIntoId] : [])))];
        if (!targets.length) break;
        const people = new Map((await this.prisma.person.findMany({ where: { accountId, id: { in: targets } }, select: { id: true, ownerId: true, mergedIntoId: true } })).map((p) => [p.id, p]));
        const next = new Map<string, { id: string; ownerId: string | null; mergedIntoId: string | null }>();
        for (const [phone, p] of current) {
          if (!p.mergedIntoId) next.set(phone, p);
          else if (people.has(p.mergedIntoId)) next.set(phone, people.get(p.mergedIntoId)!);
        }
        current = next;
      }
      // Una cadena que no termina (o pasa del tope) deja el teléfono como «existe, no se puede usar»: no se crea otro contacto.
      for (const row of rows) out.set(row.value, null);
      for (const [phone, p] of current) if (!p.mergedIntoId) out.set(phone, { id: p.id, ownerId: p.ownerId });
    }
    return out;
  }

  // ───────────── Consultas para la UI ─────────────

  async list(params: PersonFilter & { cursor?: string; take?: number }) {
    const scope = TenantContext.current();
    const take = Math.min(params.take ?? 30, 100);
    const where = personWhere(scope, params);
    const [items, total] = await Promise.all([
      this.prisma.person.findMany({
        where,
        take: take + 1,
        ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        include: {
          identifiers: { select: { type: true, value: true }, where: { retiredAt: null }, orderBy: { createdAt: 'desc' } },
          tags: { include: { tag: true } },
          assignees: { select: { userId: true } },
        },
      }),
      // El total solo se cuenta en la primera página: las siguientes ya lo saben.
      params.cursor ? Promise.resolve(null) : this.prisma.person.count({ where }),
    ]);
    const hasMore = items.length > take;
    return { items: items.slice(0, take).map(withAssigneeIds), nextCursor: hasMore ? items[take - 1].id : null, total };
  }

  /** ¿Puede esta persona del equipo ver a este contacto? Misma regla que la ficha: el asesor solo ve lo suyo, o lo que no tiene dueño. */
  async puedeVer(scope: TenantScope, personId: string): Promise<boolean> {
    const person = await this.prisma.person.findFirst({ where: { id: personId, accountId: scope.accountId }, select: { ownerId: true, assignees: { select: { userId: true } } } });
    if (!person) return false;
    if (!isAdvisorScoped(scope) || !person.ownerId) return true;
    return person.ownerId === scope.userId || person.assignees.some((a) => a.userId === scope.userId);
  }

  async get(personId: string) {
    const scope = TenantContext.current();
    const person = await this.prisma.person.findFirst({
      where: { id: personId, accountId: scope.accountId },
      include: {
        identifiers: { orderBy: { createdAt: 'asc' } },
        notes: { orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }] },
        tags: { include: { tag: true } },
        assignees: { select: { userId: true } },
      },
    });
    if (!person) throw new NotFoundException('Contacto no encontrado');
    if (isAdvisorScoped(scope) && person.ownerId && person.ownerId !== scope.userId && !person.assignees.some((a) => a.userId === scope.userId)) {
      throw new NotFoundException('Contacto no encontrado');
    }
    const suggestions = await this.prisma.identitySuggestion.findMany({
      where: { accountId: scope.accountId, status: 'PENDING', OR: [{ personId }, { candidateId: personId }] },
    });
    return { ...withAssigneeIds(person), suggestions };
  }

  /** Alta manual desde la interfaz: la persona nueva queda asignada a quien la crea. */
  async createManual(input: { name?: string; firstName?: string; lastName?: string; gender?: PersonGender; phone?: string; email?: string; /** Línea ya validada a la que queda el contacto nuevo. */ lineId?: string }) {
    const { userId } = TenantContext.current();
    const firstName = input.firstName?.trim() || undefined;
    const lastName = input.lastName?.trim() || undefined;
    // El nombre para mostrar es «nombre apellidos»: así lo ve igual toda la plataforma (lista, chat, búsqueda, avisos).
    const name = input.name?.trim() || [firstName, lastName].filter(Boolean).join(' ') || undefined;
    const result = await this.createUnowned({ name, phone: input.phone, email: input.email, source: 'MANUAL' });
    if (result.created) {
      // Los datos nuevos solo se guardan si la persona es nueva: si ya existía, no se le pisa nada.
      const data: Prisma.PersonUncheckedUpdateInput = { ownerId: userId };
      if (firstName) data.firstName = firstName;
      if (lastName) data.lastName = lastName;
      if (input.gender) data.gender = input.gender;
      if (input.lineId) data.lineId = input.lineId;
      await this.prisma.person.update({ where: { id: result.personId }, data });
    }
    return result;
  }

  /**
   * Alta sin dueño, para integraciones por API: una llave de API no es un usuario, así que no se le
   * asigna la persona. Misma regla de identidad que el resto: si el teléfono o el correo ya existen, no duplica.
   */
  async createUnowned(input: { name?: string; phone?: string; email?: string; source?: PersonSource }) {
    const { accountId } = TenantContext.current();
    const identifiers: IdentifierInput[] = [];
    if (input.phone) {
      // Un teléfono dado que no se puede normalizar se rechaza, en vez de descartarlo en silencio.
      if (!normalizePhone(input.phone)) throw new BadRequestException('El teléfono no es válido');
      identifiers.push({ type: 'PHONE', value: input.phone, method: 'MANUAL' });
    }
    if (input.email) identifiers.push({ type: 'EMAIL', value: input.email, method: 'MANUAL' });
    if (!identifiers.length) throw new BadRequestException('Escribe un teléfono o un correo');
    return this.resolvePerson(accountId, identifiers, { name: input.name, source: input.source ?? 'API', conTope: true });
  }

  /**
   * `assigneeIds`: todas las personas asignadas. La primera es el responsable principal y las demás se guardan como asignados
   * adicionales; se reemplaza el conjunto completo (una lista vacía deja el contacto sin asignar).
   */
  async update(personId: string, data: { name?: string; city?: string; language?: string; ownerId?: string | null; assigneeIds?: string[]; status?: PersonStatus; followUp?: boolean; customFields?: Record<string, unknown> }) {
    const { accountId } = TenantContext.current();
    await this.ensure(personId, accountId);
    const { assigneeIds, ...fields } = data;
    // «Desde cuándo» está en su estado: solo se reinicia si de verdad cambia.
    const cambio: { statusChangedAt?: Date } = {};
    if (fields.status) {
      const actual = await this.prisma.person.findFirst({ where: { id: personId, accountId }, select: { status: true } });
      if (actual && actual.status !== fields.status) cambio.statusChangedAt = new Date();
    }
    if (assigneeIds) {
      const ids = [...new Set(assigneeIds)];
      if (ids.length) {
        const members = await this.prisma.membership.count({ where: { accountId, userId: { in: ids }, isActive: true, role: { not: 'VIEWER' } } });
        if (members !== ids.length) throw new BadRequestException('Solo se puede asignar a personas activas del equipo');
      }
      fields.ownerId = ids[0] ?? null;
      const extras = ids.slice(1);
      const [, , updated] = await this.prisma.$transaction([
        this.prisma.personAssignee.deleteMany({ where: { personId } }),
        this.prisma.personAssignee.createMany({ data: extras.map((userId) => ({ personId, userId, accountId })) }),
        this.prisma.person.update({ where: { id: personId }, data: { ...fields, ...cambio, customFields: fields.customFields as Prisma.InputJsonValue | undefined } }),
      ]);
      await this.audit.log('person.updated', 'Person', personId, { ...fields, assigneeIds: ids });
      return updated;
    }
    // Cambiar solo al responsable principal (una persona) deja a los demás asignados como estaban, salvo que sea uno de ellos.
    if (fields.ownerId) await this.prisma.personAssignee.deleteMany({ where: { personId, userId: fields.ownerId } });
    const updated = await this.prisma.person.update({
      where: { id: personId },
      data: { ...fields, ...cambio, customFields: fields.customFields as Prisma.InputJsonValue | undefined },
    });
    await this.audit.log('person.updated', 'Person', personId, fields);
    return updated;
  }

  /**
   * Guarda un solo dato en «Datos adicionales» sin tocar los demás (el motor de flujos no tiene contexto de cuenta, así que la
   * cuenta va explícita). La suma es una sola instrucción en la base: dos respuestas a la vez no se pisan. Respeta el tope de 30
   * datos de la ficha. Devuelve si quedó guardado (`false`: la persona no es de esa cuenta o la ficha ya tiene 30 datos).
   */
  async setCustomField(accountId: string, personId: string, key: string, value: string): Promise<boolean> {
    const name = key.trim().slice(0, 40);
    if (!name) return false;
    const n = await this.prisma.$executeRaw`
      UPDATE "Person"
      SET "customFields" = COALESCE("customFields", '{}'::jsonb) || jsonb_build_object(${name}::text, ${value.slice(0, 500)}::text), "updatedAt" = now()
      WHERE "id" = ${personId} AND "accountId" = ${accountId}
        AND (COALESCE("customFields", '{}'::jsonb) ? ${name}::text OR (SELECT count(*) FROM jsonb_object_keys(COALESCE("customFields", '{}'::jsonb))) < 30)`;
    return n === 1;
  }

  /**
   * Correo de la ficha. Reemplaza al anterior (que queda como retirado, sirve para reconocerla pero no es el vigente); un correo
   * vacío deja a la persona sin correo. Un correo que ya es de otro contacto no se puede repetir: eso es una posible unión, no un cambio.
   */
  async setEmail(personId: string, raw: string | null) {
    const { accountId } = TenantContext.current();
    await this.ensure(personId, accountId);
    const value = raw?.trim().toLowerCase() || null;
    if (value) {
      const other = await this.prisma.personIdentifier.findFirst({ where: { accountId, type: 'EMAIL', scope: '', value, personId: { not: personId } }, select: { id: true } });
      if (other) throw new ConflictException('Ese correo ya pertenece a otro contacto');
    }
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.personIdentifier.updateMany({ where: { personId, type: 'EMAIL', retiredAt: null, ...(value ? { value: { not: value } } : {}) }, data: { retiredAt: now } }),
      ...(value
        ? [
            this.prisma.personIdentifier.upsert({
              where: { accountId_type_value_scope: { accountId, type: 'EMAIL', value, scope: '' } },
              create: { accountId, personId, type: 'EMAIL', value, scope: '', method: 'MANUAL' },
              update: { retiredAt: null },
            }),
          ]
        : []),
    ]);
    await this.audit.log('person.email.updated', 'Person', personId, { hasEmail: !!value });
    return { email: value };
  }

  /**
   * `mentionIds`: las personas del equipo a las que se les avisa (`@asesor`). Solo cuentan miembros activos que pueden
   * escribir y nunca quien escribe la nota. Un fallo al avisar no impide guardar la nota.
   */
  async addNote(personId: string, body: string, pinned = false, conversationId?: string, mentionIds: string[] = []) {
    const { accountId, userId } = TenantContext.current();
    await this.ensure(personId, accountId);
    const note = pinned
      ? (await this.prisma.$transaction([this.prisma.personNote.updateMany({ where: { personId, pinned: true }, data: { pinned: false } }), this.prisma.personNote.create({ data: { accountId, personId, authorId: userId, body, pinned } })]))[1]
      : await this.prisma.personNote.create({ data: { accountId, personId, authorId: userId, body, pinned } });
    await this.avisarMenciones(accountId, userId, personId, note.id, body, mentionIds);
    await this.registrarEnChat(accountId, personId, conversationId, userId, 'añadió una nota en la ficha', body);
    return note;
  }

  private async avisarMenciones(accountId: string, authorId: string, personId: string, noteId: string, body: string, mentionIds: string[]) {
    const ids = [...new Set(mentionIds)].filter((id) => id !== authorId);
    if (!ids.length) return;
    try {
      const members = await this.prisma.membership.findMany({ where: { accountId, userId: { in: ids }, isActive: true, role: { not: 'VIEWER' } }, select: { userId: true } });
      if (!members.length) return;
      const [author, person] = await Promise.all([this.prisma.user.findUnique({ where: { id: authorId }, select: { name: true } }), this.prisma.person.findFirst({ where: { id: personId, accountId }, select: { name: true } })]);
      await this.events.publish(accountId, 'person.mentioned', { personId, noteId, mentionedUserIds: members.map((m) => m.userId), authorName: author?.name ?? 'Alguien del equipo', personName: person?.name ?? null, snippet: body.slice(0, 140) });
    } catch {
      /* el aviso es un extra: la nota ya quedó guardada */
    }
  }

  /** Fija una nota arriba de la ficha (solo una a la vez) o la suelta. El observador no puede. */
  async setNotePinned(personId: string, noteId: string, pinned: boolean) {
    const { accountId, role } = TenantContext.current();
    if (role === 'VIEWER') throw new ForbiddenException('Solo quien escribe o gestiona puede fijar notas');
    await this.ensure(personId, accountId);
    const note = await this.prisma.personNote.findFirst({ where: { id: noteId, personId, accountId }, select: { id: true } });
    if (!note) throw new NotFoundException('La nota no existe');
    await this.prisma.$transaction([
      ...(pinned ? [this.prisma.personNote.updateMany({ where: { personId, pinned: true, id: { not: noteId } }, data: { pinned: false } })] : []),
      this.prisma.personNote.update({ where: { id: noteId }, data: { pinned } }),
    ]);
    return { id: noteId, pinned };
  }

  /** Quitar una nota de la ficha: la puede quitar quien la escribió o quien gestiona el equipo. El observador, no. */
  async removeNote(personId: string, noteId: string, conversationId?: string) {
    const { accountId, userId, role } = TenantContext.current();
    await this.ensure(personId, accountId);
    const note = await this.prisma.personNote.findFirst({ where: { id: noteId, personId, accountId } });
    if (!note) throw new NotFoundException('La nota no existe');
    if (role === 'VIEWER' || (role === 'ADVISOR' && note.authorId !== userId)) {
      throw new ForbiddenException('Solo puede quitar la nota quien la escribió o quien gestiona el equipo');
    }
    await this.prisma.personNote.delete({ where: { id: noteId } });
    await this.registrarEnChat(accountId, personId, conversationId, userId, 'quitó una nota de la ficha', note.body);
    return { ok: true };
  }

  /** Deja escrito en el chat quién hizo la acción (solo si el chat es de esa persona y de esta cuenta). */
  private async registrarEnChat(accountId: string, personId: string, conversationId: string | undefined, userId: string, accion: string, texto: string) {
    if (!conversationId) return;
    const chat = await this.prisma.conversation.findFirst({ where: { id: conversationId, accountId, personId }, select: { id: true } });
    if (!chat) return;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    await this.prisma.message.create({
      data: { accountId, conversationId, direction: 'OUTBOUND', senderType: 'SYSTEM', type: 'NOTE', body: `📝 ${user?.name ?? 'Un usuario'} ${accion}:
«${texto.length > 300 ? `${texto.slice(0, 300)}…` : texto}»`, status: 'SENT' },
    });
  }

  /**
   * Elimina contactos de verdad, con todo lo suyo (chats, mensajes, oportunidades, tareas, etiquetas, notas y
   * sugerencias de unión). Definitivo. Solo cuentan los de esta cuenta; devuelve cuántos se eliminaron.
   */
  async removeMany(ids: string[]) {
    const { accountId, role, userId } = TenantContext.current();
    if (!['OWNER', 'ADMIN', 'MANAGER'].includes(role)) throw new ForbiddenException('Solo quien gestiona el equipo puede eliminar contactos');
    const mine = await this.prisma.person.findMany({ where: { accountId, id: { in: ids } }, select: { id: true } });
    const found = mine.map((p) => p.id);
    if (found.length === 0) return { deleted: 0 };
    await this.prisma.$transaction([
      this.prisma.identitySuggestion.deleteMany({ where: { accountId, OR: [{ personId: { in: found } }, { candidateId: { in: found } }] } }),
      this.prisma.person.deleteMany({ where: { accountId, id: { in: found } } }),
    ]);
    // Los ids van en el detalle: en entityId una lista larga (150 contactos ≈ 5 400 caracteres) no cabe en el índice por entidad.
    await this.audit.log('person.deleted', 'Person', undefined, { count: found.length, ids: found, by: userId });
    return { deleted: found.length };
  }

  async optOut(personId: string) {
    const { accountId } = TenantContext.current();
    await this.ensure(personId, accountId);
    return this.prisma.person.update({ where: { id: personId }, data: { optedOutAt: new Date() } });
  }

  // ───────────── API para otros módulos (sin contexto HTTP) ─────────────

  /** Foto y canal de cada contacto, para listas como la agenda. El canal sale de con qué se le reconoce. */
  async fichasBreves(accountId: string, personIds: string[]): Promise<{ id: string; avatarUrl: string | null; canal: CanalDeContacto | null }[]> {
    const rows = await this.prisma.person.findMany({
      where: { accountId, id: { in: personIds } },
      select: { id: true, avatarUrl: true, identifiers: { where: { retiredAt: null }, select: { type: true } } },
    });
    return rows.map((r) => ({ id: r.id, avatarUrl: r.avatarUrl, canal: canalDe(r.identifiers.map((i) => i.type)) }));
  }

  findById(accountId: string, personId: string) {
    return this.prisma.person.findFirst({
      where: { id: personId, accountId },
      include: { identifiers: { select: { type: true, value: true, scope: true } } },
    });
  }

  updateFromAi(personId: string, data: { summary?: string; score?: number; qualification?: unknown; name?: string; city?: string }) {
    return this.prisma.person.update({
      where: { id: personId },
      data: { ...data, qualification: data.qualification as Prisma.InputJsonValue | undefined },
    });
  }

  setOwnerIfEmpty(personId: string, ownerId: string) {
    return this.prisma.person.updateMany({ where: { id: personId, ownerId: null }, data: { ownerId } });
  }

  setOwner(personId: string, ownerId: string) {
    return this.prisma.person.update({ where: { id: personId }, data: { ownerId } });
  }

  private async ensure(personId: string, accountId: string) {
    const exists = await this.prisma.person.count({ where: { id: personId, accountId } });
    if (!exists) throw new NotFoundException('Contacto no encontrado');
  }
}

/** Los asignados adicionales como lista de ids de usuario (lo que usa el frontend), sin el detalle de la tabla. */
function withAssigneeIds<T extends { assignees: { userId: string }[] }>({ assignees, ...person }: T) {
  return { ...person, assigneeIds: assignees.map((a) => a.userId) };
}
