import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext, isAdvisorScoped } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { ImportReadError, readImportFile } from '../broadcasts/import-reader.js';
import { IdentityService } from '../identity/identity.service.js';
import { PHONE_COUNTRIES, classifyImportedPhone, formatPhone } from '../identity/phone.js';
import { personWhere } from '../identity/person-filter.js';
import { SOURCE_LABEL, STATUS_LABEL } from '../identity/person-source.js';
import { filterBody, toPersonFilter } from './contacts-filter.js';
import { IMPORT_FIELDS, buildCsv, buildXlsx, cleanEmail, splitTagNames, suggestMapping, zip, type ImportMapping } from './contacts-files.js';
import { ContactsExportProgressService } from './contacts-export-progress.service.js';
import { ContactsExportMediaService, exportMediaSchema, hasMedia, type PersonaDeExportacion } from './contacts-export-media.service.js';

/** Tope de filas de una exportación: más que eso se hace por partes (filtrando por etiqueta o responsable). */
export const EXPORT_MAX_ROWS = 20000;
const PAGE = 1000;
/** Cuántas etiquetas nuevas puede crear una sola carga (para que una columna mal elegida no llene el catálogo). */
export const IMPORT_MAX_NEW_TAGS = 20;
/** Cuántas filas rechazadas se devuelven con su motivo. */
const REJECTED_LIST_CAP = 500;

/** Cuántas filas con problemas se devuelven al revisar una carga. */
const ISSUE_CAP = 500;

export interface ImportIssue {
  /** Posición de la fila entre los datos (1 = la primera después de los títulos). */
  row: number;
  name: string;
  phone: string;
  reason: 'NO_PHONE' | 'INVALID' | 'DUPLICATE';
}

export interface ImportCheck {
  total: number;
  willCreate: number;
  existing: number;
  noPhone: number;
  invalid: number;
  duplicates: number;
  issues: ImportIssue[];
  truncated: boolean;
}

export interface IncomingFile {
  buffer: Buffer;
  originalname: string;
}

// ───────────── Columnas de la exportación

const GENERO: Record<string, string> = { FEMALE: 'Mujer', MALE: 'Hombre', OTHER: 'Otro' };
const fecha = (d: Date | null | undefined) =>
  d ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' }).format(d) : '';

type ExportPerson = Prisma.PersonGetPayload<{ include: { identifiers: { select: { type: true; value: true; retiredAt: true } }; tags: { include: { tag: { select: { name: true } } } } } }>;

/** Cada columna que se puede exportar: su título en el archivo y cómo se saca el valor de la persona. */
export const EXPORT_COLUMNS = {
  name: { label: 'Nombre', value: (p: ExportPerson) => p.name ?? '' },
  firstName: { label: 'Nombres', value: (p: ExportPerson) => p.firstName ?? '' },
  lastName: { label: 'Apellidos', value: (p: ExportPerson) => p.lastName ?? '' },
  gender: { label: 'Género', value: (p: ExportPerson) => (p.gender ? GENERO[p.gender] : '') },
  phone: { label: 'Teléfono', value: (p: ExportPerson) => phoneOf(p) },
  email: { label: 'Correo', value: (p: ExportPerson) => p.identifiers.find((i) => i.type === 'EMAIL' && !i.retiredAt)?.value ?? '' },
  city: { label: 'Ciudad', value: (p: ExportPerson) => p.city ?? '' },
  language: { label: 'Idioma', value: (p: ExportPerson) => p.language ?? '' },
  tags: { label: 'Etiquetas', value: (p: ExportPerson) => p.tags.map((t) => t.tag.name).join(', ') },
  status: { label: 'Embudo', value: (p: ExportPerson) => STATUS_LABEL[p.status] },
  source: { label: 'Origen', value: (p: ExportPerson) => (p.source ? SOURCE_LABEL[p.source] : '') },
  owner: { label: 'Responsable', value: (p: ExportPerson, owners: Map<string, string>) => (p.ownerId ? (owners.get(p.ownerId) ?? '') : '') },
  createdAt: { label: 'Fecha de creación', value: (p: ExportPerson) => fecha(p.createdAt) },
  updatedAt: { label: 'Última actividad', value: (p: ExportPerson) => fecha(p.updatedAt) },
  consent: { label: 'Consentimiento', value: (p: ExportPerson) => (p.consentAt ? fecha(p.consentAt) : 'Sin registro') },
  optedOut: { label: 'No contactar', value: (p: ExportPerson) => (p.optedOutAt ? `Sí (${fecha(p.optedOutAt)})` : 'No') },
} as const;
export type ExportColumnKey = keyof typeof EXPORT_COLUMNS;
export const EXPORT_COLUMN_KEYS = Object.keys(EXPORT_COLUMNS) as [ExportColumnKey, ...ExportColumnKey[]];

function phoneOf(p: ExportPerson): string {
  const raw = p.identifiers.find((i) => i.type === 'PHONE' && !i.retiredAt)?.value;
  return raw ? formatPhone(raw) : '';
}

export const exportSchema = filterBody.extend({
  columns: z.array(z.enum(EXPORT_COLUMN_KEYS)).min(1, 'Elige al menos un dato para exportar').max(EXPORT_COLUMN_KEYS.length),
  format: z.enum(['xlsx', 'csv']).default('xlsx'),
  /** Solo estas personas (las elegidas en la lista). Sin esto se exporta todo lo que coincide con los filtros. */
  ids: z.array(z.string().min(1)).min(1).max(5000).optional(),
  /** Mensajes y archivos del chat de cada contacto. Con alguno marcado, la descarga es un .zip con una carpeta por contacto. */
  media: exportMediaSchema.optional(),
  /** Un código que elige la pantalla para consultar el avance de esta descarga mientras se arma. */
  exportId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional(),
});
export type ExportInput = z.infer<typeof exportSchema>;

// ───────────── Carga

/** Orígenes que se pueden asignar a toda una carga. */
export const IMPORT_ORIGINS = ['IMPORT', 'META_AD', 'WHATSAPP', 'INSTAGRAM', 'MESSENGER', 'TELEGRAM', 'TIKTOK', 'WEBCHAT', 'MANUAL'] as const;

const columnIndex = z.number().int().min(0).max(199).nullable();
export const importOptionsSchema = z.object({
  mapping: z.object({ phone: columnIndex, name: columnIndex, email: columnIndex, city: columnIndex, tags: columnIndex }),
  /** Etiqueta que reciben todos los contactos de la carga; sin ella se usa «Importación AAAA-MM-DD». */
  tagId: z.string().min(1).optional(),
  /** Varias etiquetas para toda la carga (se suman a `tagId` si vienen las dos). */
  tagIds: z.array(z.string().min(1)).max(20).optional(),
  /** De dónde vienen estos contactos (cuenta en las cifras de origen); sin él, «Importación». */
  origin: z.enum(IMPORT_ORIGINS).optional(),
  /** Asesor a quien quedan asignados los contactos nuevos de la carga. `null`: sin asesor. Sin el dato (cargas automáticas), quien importa. */
  ownerId: z.string().min(1).nullable().optional(),
  /** Línea (número o cuenta conectada) a la que se cargan los contactos. */
  channelId: z.string().min(1).optional(),
  /** País de los números que vienen sin código (código sin «+»); sin él, Colombia (57). */
  country: z.string().refine((c) => PHONE_COUNTRIES.some((p) => p.code === c), 'País no válido').optional(),
});
export type ImportOptions = z.infer<typeof importOptionsSchema>;

export interface ImportSummary {
  accepted: number;
  created: number;
  existing: number;
  rejectedCount: number;
  rejected: { row: number; reason: 'NO_PHONE' | 'DUPLICATE' | 'NOT_LOADED' }[];
  truncated: boolean;
  /** La primera etiqueta de la carga. */
  tag: { id: string; name: string };
  /** Todas las etiquetas que recibió la carga. */
  tags: { id: string; name: string }[];
  /** Quiénes se crearon en esta carga; solo si se pide (para poder deshacerla). */
  createdIds?: string[];
}

@Injectable()
export class ContactsFilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly audit: AuditService,
    private readonly exportMedia: ContactsExportMediaService,
    private readonly exportProgress: ContactsExportProgressService,
  ) {}

  // ───────────── Exportar

  async export(input: ExportInput): Promise<{ filename: string; contentType: string; buffer: Buffer; rows: number }> {
    const scope = TenantContext.current();
    // Mismos filtros que la lista (y las acciones masivas): lo que se ve es lo que se exporta.
    const where = personWhere(scope, toPersonFilter(input));
    if (input.ids) where.id = { in: input.ids };

    const columns = [...new Set(input.columns)];
    const owners = new Map<string, string>();
    if (columns.includes('owner')) {
      const members = await this.prisma.membership.findMany({ where: { accountId: scope.accountId }, select: { userId: true, user: { select: { name: true } } } });
      for (const m of members) owners.set(m.userId, m.user.name);
    }

    const rows: string[][] = [];
    const people: PersonaDeExportacion[] = [];
    let cursor: string | undefined;
    while (rows.length < EXPORT_MAX_ROWS) {
      const page = await this.prisma.person.findMany({
        where,
        take: Math.min(PAGE, EXPORT_MAX_ROWS - rows.length),
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        include: {
          identifiers: { select: { type: true, value: true, retiredAt: true }, orderBy: { createdAt: 'desc' } },
          tags: { include: { tag: { select: { name: true } } } },
        },
      });
      if (!page.length) break;
      for (const person of page) {
        rows.push(columns.map((key) => EXPORT_COLUMNS[key].value(person, owners)));
        if (hasMedia(input.media)) people.push({ id: person.id, name: person.name, phone: phoneOf(person) });
      }
      cursor = page[page.length - 1].id;
      if (page.length < PAGE) break;
    }

    const headers = columns.map((key) => EXPORT_COLUMNS[key].label);
    const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date());
    await this.audit.log('contacts.exported', 'Person', undefined, { file: input.media && hasMedia(input.media) ? `contactos-${stamp}.zip` : `contactos-${stamp}.${input.format}`, rows: rows.length, columns, format: input.format, scoped: !!input.ids, media: input.media ?? null });
    if (input.media && hasMedia(input.media)) {
      // Con mensajes o archivos: un .zip con la hoja de datos y una carpeta por contacto.
      const hoja = input.format === 'csv' ? { name: 'contactos.csv', data: buildCsv(headers, rows) } : { name: 'contactos.xlsx', data: buildXlsx(headers, rows) };
      const { accountId } = scope;
      const id = input.exportId;
      if (id) this.exportProgress.iniciar(accountId, id, people.length);
      const avance = id ? { chat: (n: string, m: number, i: number) => this.exportProgress.chat(accountId, id, n, m, i), archivo: (n: string, c: string) => this.exportProgress.archivo(accountId, id, n, c) } : undefined;
      let partes;
      try {
        partes = await this.exportMedia.armar(people, input.media, { headers, rows }, avance); // incluye el index.html: el visor que se abre primero
      } finally {
        if (id) this.exportProgress.terminar(accountId, id);
      }
      return { filename: `contactos-${stamp}.zip`, contentType: 'application/zip', buffer: zip([hoja, ...partes]), rows: rows.length };
    }
    return input.format === 'csv'
      ? { filename: `contactos-${stamp}.csv`, contentType: 'text/csv; charset=utf-8', buffer: buildCsv(headers, rows), rows: rows.length }
      : { filename: `contactos-${stamp}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buildXlsx(headers, rows), rows: rows.length };
  }

  // ───────────── Importar

  /** Lee el archivo y propone qué columna es cada dato. No guarda nada. */
  async preview(file?: IncomingFile) {
    const read = await this.read(file);
    return {
      columns: read.columns,
      sample: read.sample,
      rowCount: read.rows.length,
      suggested: suggestMapping(read.columns, read.suggestedPhoneColumn),
    };
  }

  /** Hoja de Excel de ejemplo con las columnas que entiende la carga, para que la persona la llene y la suba. */
  template(): { filename: string; contentType: string; buffer: Buffer } {
    const headers = ['Nombre', 'Teléfono', 'Correo', 'Ciudad', 'Etiquetas'];
    const rows = [
      ['María Pérez', '300 123 4567', 'maria@correo.com', 'Medellín', 'Interesado, VIP'],
      ['Juan Gómez', '+57 318 508 3892', 'juan@correo.com', 'Bogotá', ''],
    ];
    return { filename: 'plantilla-contactos.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buildXlsx(headers, rows, 'Contactos') };
  }

  /**
   * Revisa el archivo con las columnas elegidas SIN crear nada: cuántos contactos serían nuevos, cuántos ya existen y qué filas
   * traen problemas (sin teléfono, teléfono inválido o repetido en el archivo), con lo que hay que corregir.
   */
  async check(file: IncomingFile | undefined, rawOptions: string): Promise<ImportCheck> {
    const scope = TenantContext.current();
    let options: ImportOptions;
    try {
      options = importOptionsSchema.parse(JSON.parse(rawOptions));
    } catch {
      throw new BadRequestException('Las opciones de la carga no son válidas');
    }
    const read = await this.read(file);
    const { mapping } = options;
    if (mapping.phone === null) throw new BadRequestException('Elige la columna del teléfono');
    if (mapping.phone >= read.columns.length) throw new BadRequestException('La columna elegida no existe en el archivo');
    const cell = (row: string[], field: keyof ImportMapping) => (mapping[field] === null || (mapping[field] as number) >= read.columns.length ? '' : (row[mapping[field] as number] ?? '').trim());

    const issues: ImportIssue[] = [];
    const seen = new Set<string>();
    const phones: string[] = [];
    let noPhone = 0;
    let invalid = 0;
    let duplicates = 0;
    read.rows.forEach((row, i) => {
      const phone = cell(row, 'phone');
      const parsed = classifyImportedPhone(phone, options.country);
      const base = { row: i + 1, name: cell(row, 'name'), phone };
      if (parsed.kind === 'empty') {
        noPhone++;
        if (issues.length < ISSUE_CAP) issues.push({ ...base, reason: 'NO_PHONE' });
      } else if (parsed.kind === 'invalid') {
        invalid++;
        if (issues.length < ISSUE_CAP) issues.push({ ...base, reason: 'INVALID' });
      } else if (seen.has(parsed.phone)) {
        duplicates++;
        if (issues.length < ISSUE_CAP) issues.push({ ...base, reason: 'DUPLICATE' });
      } else {
        seen.add(parsed.phone);
        phones.push(parsed.phone);
      }
    });
    const existing = (await this.identity.existingPhones(scope.accountId, phones)).size;
    return {
      total: read.rows.length,
      willCreate: phones.length - existing,
      existing,
      noPhone,
      invalid,
      duplicates,
      issues,
      truncated: noPhone + invalid + duplicates > issues.length,
    };
  }

  async import(file: IncomingFile | undefined, rawOptions: string, manual = false): Promise<ImportSummary> {
    const scope = TenantContext.current();
    let options: ImportOptions;
    try {
      options = importOptionsSchema.parse(JSON.parse(rawOptions));
    } catch {
      throw new BadRequestException('Las opciones de la carga no son válidas');
    }
    const read = await this.read(file);
    const { mapping } = options;
    if (mapping.phone === null) throw new BadRequestException('Elige la columna del teléfono');
    const chosen = IMPORT_FIELDS.flatMap((f) => (mapping[f] === null ? [] : [mapping[f] as number]));
    if (chosen.some((i) => i >= read.columns.length)) throw new BadRequestException('Una de las columnas elegidas no existe en el archivo');
    if (new Set(chosen).size !== chosen.length) throw new BadRequestException('Cada columna solo puede usarse para un dato');

    const tags = await this.loadTags(scope.accountId, [...(options.tagId ? [options.tagId] : []), ...(options.tagIds ?? [])]);
    const tag = tags[0];
    // Quien es asesor solo ve lo suyo: «sin asesor» no se le permite (no podría ver lo que cargó); queda a su nombre.
    const ownerId = await this.loadOwner(scope.accountId, scope.userId, isAdvisorScoped(scope) && options.ownerId === null ? undefined : options.ownerId);
    const lineId = await this.loadLine(scope.accountId, options.channelId);
    const cell = (row: string[], field: keyof ImportMapping) => (mapping[field] === null ? undefined : (row[mapping[field] as number] ?? '').trim());
    // Sin duplicados: si el correo de una fila ya es de un contacto, el teléfono nuevo se le suma a esa persona en vez de crear otra.
    const emailOwners = await this.linkPhonesByEmail(scope.accountId, options.country, read.rows.map((row, i) => ({ row: i + 1, phone: cell(row, 'phone'), email: cleanEmail(cell(row, 'email')) ?? undefined })));
    const { results } = await this.identity.importContacts(
      scope.accountId,
      read.rows.map((row, i) => ({ row: i + 1, phone: cell(row, 'phone'), name: cell(row, 'name') })),
      { ownerId, tagId: tag.id, extraTagIds: tags.slice(1).map((t) => t.id), source: options.origin, country: options.country },
    );

    // Correo y teléfono de dos personas distintas: no se funden solas; queda la sugerencia para que una persona decida.
    for (const r of results) {
      const email = r.personId ? cleanEmail(cell(read.rows[r.row - 1], 'email')) : null;
      const owner = email ? emailOwners.get(email) : undefined;
      if (r.personId && owner && owner !== r.personId) await this.identity.suggestMerge(scope.accountId, r.personId, owner, 'El correo y el teléfono de una carga son de personas distintas');
    }

    // Datos extra de las filas aceptadas: ciudad (solo si la ficha no la tenía), correo y etiquetas propias de la fila.
    const accepted = results.flatMap((r) => (r.personId ? [{ personId: r.personId, row: read.rows[r.row - 1] }] : []));
    await this.applyExtras(scope.accountId, scope.userId, accepted, (row, f) => cell(row, f));

    // Los contactos que ya estaban y solo decían «Importación» o no tenían origen pasan a tener el de esta carga.
    if (options.origin && options.origin !== 'IMPORT' && accepted.length) {
      const ids = [...new Set(accepted.map((a) => a.personId))];
      for (let i = 0; i < ids.length; i += 1000) {
        await this.prisma.person.updateMany({ where: { accountId: scope.accountId, id: { in: ids.slice(i, i + 1000) }, OR: [{ source: null }, { source: 'IMPORT' }] }, data: { source: options.origin } });
      }
    }

    // Quedan en la pestaña de esa línea. Quien ya tenía otra línea de carga la conserva.
    if (lineId && accepted.length) {
      const ids = [...new Set(accepted.map((a) => a.personId))];
      for (let i = 0; i < ids.length; i += 1000) {
        await this.prisma.person.updateMany({ where: { accountId: scope.accountId, id: { in: ids.slice(i, i + 1000) }, lineId: null }, data: { lineId } });
      }
    }

    const rejected = results.flatMap((r) => (r.reason ? [{ row: r.row, reason: r.reason }] : []));
    const created = results.filter((r) => r.created).length;
    await this.audit.log('contacts.imported', 'Person', undefined, { accepted: accepted.length, created, rejected: rejected.length, tagId: tag.id, tagIds: tags.map((t) => t.id), ownerId, lineId, manual, file: manual ? (file?.originalname?.slice(0, 120) ?? null) : null, origin: options.origin ?? 'IMPORT' });
    return {
      accepted: accepted.length,
      created,
      existing: accepted.length - created,
      rejectedCount: rejected.length,
      rejected: rejected.slice(0, REJECTED_LIST_CAP),
      truncated: rejected.length > REJECTED_LIST_CAP,
      tag,
      tags,
      ...(manual ? { createdIds: results.flatMap((r) => (r.created && r.personId ? [r.personId] : [])) } : {}),
    };
  }

  /** Correo → persona vigente que lo tiene. Además, a quien tiene el correo de una fila se le suma el teléfono de esa fila si aún no es de nadie. */
  private async linkPhonesByEmail(accountId: string, country: string | undefined, rows: { row: number; phone?: string; email?: string }[]): Promise<Map<string, string>> {
    const emails = [...new Set(rows.flatMap((r) => (r.email ? [r.email] : [])))];
    const owners = new Map<string, string>();
    for (let i = 0; i < emails.length; i += 1000) {
      const found = await this.prisma.personIdentifier.findMany({
        where: { accountId, type: 'EMAIL', scope: '', value: { in: emails.slice(i, i + 1000) }, person: { mergedIntoId: null } },
        select: { value: true, personId: true },
      });
      for (const f of found) owners.set(f.value, f.personId);
    }
    if (!owners.size) return owners;
    const phoneOf = (raw?: string): string | null => {
      const parsed = classifyImportedPhone(raw, country);
      return parsed.kind === 'ok' ? parsed.phone : null;
    };
    const phones = rows.flatMap((r) => (r.email && owners.has(r.email) && phoneOf(r.phone) ? [phoneOf(r.phone) as string] : []));
    const taken = new Set<string>();
    for (let i = 0; i < phones.length; i += 1000) {
      const found = await this.prisma.personIdentifier.findMany({ where: { accountId, type: 'PHONE', scope: '', value: { in: phones.slice(i, i + 1000) } }, select: { value: true } });
      for (const f of found) taken.add(f.value);
    }
    for (const r of rows) {
      const phone = phoneOf(r.phone);
      if (!r.email || !phone || taken.has(phone)) continue;
      const owner = owners.get(r.email);
      if (!owner) continue;
      await this.identity.attachIdentifiers(accountId, owner, [{ type: 'PHONE', value: phone, method: 'MANUAL' }]);
      taken.add(phone);
    }
    return owners;
  }

  private async read(file?: IncomingFile) {
    if (!file?.buffer?.length) throw new BadRequestException('Falta el archivo');
    try {
      return await readImportFile(file.buffer);
    } catch (error) {
      if (error instanceof ImportReadError) throw new UnprocessableEntityException({ message: error.message, code: error.code });
      throw error;
    }
  }

  /** La línea elegida: tiene que ser una conexión de esta cuenta. */
  /** La línea elegida para un contacto nuevo (tiene que ser de esta cuenta), o nada si no se eligió. */
  lineOf(channelId?: string): Promise<string | null> {
    return this.loadLine(TenantContext.current().accountId, channelId);
  }

  private async loadLine(accountId: string, channelId?: string): Promise<string | null> {
    if (!channelId) return null;
    const line = await this.prisma.channelConnection.findFirst({ where: { id: channelId, accountId }, select: { id: true } });
    if (!line) throw new BadRequestException('Elige una línea conectada de tu cuenta');
    return line.id;
  }

  /** El asesor elegido para la carga: tiene que ser una persona activa del equipo que pueda tener contactos (no una observadora). `null` es «sin asesor»; sin el dato, quien importa. */
  private async loadOwner(accountId: string, me: string, ownerId?: string | null): Promise<string | null> {
    if (ownerId === null) return null;
    if (!ownerId || ownerId === me) return me;
    const member = await this.prisma.membership.findFirst({ where: { accountId, userId: ownerId, isActive: true, role: { not: 'VIEWER' } }, select: { userId: true } });
    if (!member) throw new BadRequestException('Elige a una persona activa del equipo para asignar los contactos');
    return member.userId;
  }

  /** Las etiquetas elegidas (todas de esta cuenta), o «Importación AAAA-MM-DD» si no se eligió ninguna (se reutiliza si ya existe, para no repetir una por carga del mismo día). */
  private async loadTags(accountId: string, tagIds: string[]): Promise<{ id: string; name: string }[]> {
    const ids = [...new Set(tagIds)];
    if (ids.length) {
      const found = await this.prisma.tag.findMany({ where: { id: { in: ids }, accountId }, select: { id: true, name: true } });
      if (found.length !== ids.length) throw new BadRequestException('Una de las etiquetas elegidas no existe');
      return ids.map((id) => found.find((t) => t.id === id)!);
    }
    const name = `Importación ${new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date())}`;
    return [await this.prisma.tag.upsert({ where: { accountId_name: { accountId, name } }, create: { accountId, name, color: '#2563eb', category: 'origen' }, update: {}, select: { id: true, name: true } })];
  }

  private async applyExtras(accountId: string, userId: string, accepted: { personId: string; row: string[] }[], cell: (row: string[], f: keyof ImportMapping) => string | undefined) {
    if (!accepted.length) return;

    // Ciudad: se agrupa por valor para actualizar de a muchas; no pisa una ciudad que la ficha ya tenía.
    const byCity = new Map<string, string[]>();
    for (const { personId, row } of accepted) {
      const city = Array.from(cell(row, 'city') ?? '').slice(0, 80).join('').trim();
      if (city) byCity.set(city, [...(byCity.get(city) ?? []), personId]);
    }
    for (const [city, ids] of byCity) await this.prisma.person.updateMany({ where: { accountId, id: { in: ids }, city: null }, data: { city } });

    // Correo: si ya pertenece a otra persona (llave única de la cuenta), se omite sin error.
    const emails = accepted.flatMap(({ personId, row }) => {
      const value = cleanEmail(cell(row, 'email'));
      return value ? [{ accountId, personId, type: 'EMAIL' as const, value, scope: '', method: 'MANUAL' as const }] : [];
    });
    for (let i = 0; i < emails.length; i += 1000) await this.prisma.personIdentifier.createMany({ data: emails.slice(i, i + 1000), skipDuplicates: true });

    // Etiquetas de la columna: se usan las que existen (sin distinguir mayúsculas) y se crean las que falten, con tope.
    const wanted = accepted.map(({ personId, row }) => ({ personId, names: splitTagNames(cell(row, 'tags')) })).filter((w) => w.names.length);
    if (!wanted.length) return;
    const catalog = new Map((await this.prisma.tag.findMany({ where: { accountId }, select: { id: true, name: true } })).map((t) => [t.name.toLowerCase(), t.id]));
    let made = 0;
    for (const name of new Set(wanted.flatMap((w) => w.names))) {
      if (catalog.has(name.toLowerCase()) || made >= IMPORT_MAX_NEW_TAGS) continue;
      const tag = await this.prisma.tag.create({ data: { accountId, name, color: '#71717a' }, select: { id: true } });
      catalog.set(name.toLowerCase(), tag.id);
      made++;
    }
    const links = wanted.flatMap((w) => w.names.flatMap((name) => (catalog.has(name.toLowerCase()) ? [{ accountId, personId: w.personId, tagId: catalog.get(name.toLowerCase())!, source: 'MANUAL' as const, addedById: userId }] : [])));
    for (let i = 0; i < links.length; i += 1000) await this.prisma.personTag.createMany({ data: links.slice(i, i + 1000), skipDuplicates: true });
  }
}
