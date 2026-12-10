import { BadRequestException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { z } from 'zod';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { ContactImportSource, Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { ImportReadError, readImportFile } from '../broadcasts/import-reader.js';
import { IMPORT_FIELDS, type ImportMapping } from './contacts-files.js';
import { IMPORT_ORIGINS } from './contacts-files.service.js';
import { ContactsFilesService } from './contacts-files.service.js';
import { SourceError, fetchPublicFile, normalizeSourceUrl } from './source-url.js';

/** Cada cuánto se puede releer una fuente (minutos). */
export const SOURCE_INTERVALS = [15, 30, 60, 360, 1440] as const;
/** Fuentes por cuenta. */
export const MAX_SOURCES = 10;
/** Fallos seguidos tras los cuales la fuente se pausa sola. */
export const MAX_FAILURES = 5;
/** Fuentes que se leen por vuelta del reloj (cada minuto): las demás esperan a la siguiente. */
const PER_TICK = 3;

const columnIndex = z.number().int().min(0).max(199).nullable();
const mappingSchema = z.object({ phone: columnIndex, name: columnIndex, email: columnIndex, city: columnIndex, tags: columnIndex });
const interval = z.number().refine((n) => (SOURCE_INTERVALS as readonly number[]).includes(n), 'Frecuencia no válida');

export const previewSourceSchema = z.object({ url: z.string().trim().min(1).max(2000) });
export const createSourceSchema = z.object({
  name: z.string().trim().min(1).max(60),
  url: z.string().trim().min(1).max(2000),
  mapping: mappingSchema,
  tagId: z.string().min(1).optional(),
  origin: z.enum(IMPORT_ORIGINS).optional(),
  channelId: z.string().min(1).optional(),
  everyMinutes: interval,
});
export const updateSourceSchema = z.object({ name: z.string().trim().min(1).max(60).optional(), everyMinutes: interval.optional(), enabled: z.boolean().optional() });
export type CreateSourceInput = z.infer<typeof createSourceSchema>;
export type UpdateSourceInput = z.infer<typeof updateSourceSchema>;

export interface SourceView {
  id: string;
  name: string;
  url: string;
  kind: string;
  tag: { id: string; name: string } | null;
  origin: string | null;
  channelId: string | null;
  everyMinutes: number;
  enabled: boolean;
  nextRunAt: Date;
  lastRunAt: Date | null;
  lastStatus: string | null;
  lastError: string | null;
  lastSummary: unknown;
  failures: number;
}

/** Mensaje que se le puede enseñar a la persona. Lo que no se reconoce no se muestra tal cual (no filtra detalles internos). */
export function friendlyError(error: unknown): string {
  if (error instanceof SourceError) return error.message;
  if (error instanceof ImportReadError) return error.message;
  if (error instanceof BadRequestException || error instanceof UnprocessableEntityException) {
    const r = error.getResponse();
    const m = typeof r === 'string' ? r : (r as { message?: unknown }).message;
    if (typeof m === 'string') return m;
  }
  return 'No se pudo leer la fuente. Revisa que el enlace siga abierto.';
}

/**
 * Importación automática: una hoja de Google Sheets (compartida con «cualquiera con el enlace») o un enlace a un CSV/XLSX que
 * se vuelve a leer cada cierto tiempo. Cada lectura usa exactamente el mismo proceso que la carga manual (sin duplicar, con la
 * misma etiqueta de origen), así que lo que ya existe no se repite y solo entra lo nuevo.
 */
@Injectable()
export class ContactsSourcesService {
  private readonly logger = new Logger(ContactsSourcesService.name);
  private running = false;
  /** El reloj corre salvo que se apague con `CONTACT_SYNC_ENABLED=false` (por ejemplo, en una réplica que no debe sincronizar). */
  enabled: () => boolean = () => process.env.CONTACT_SYNC_ENABLED !== 'false' && process.env.NODE_ENV !== 'test';

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: ContactsFilesService,
    private readonly audit: AuditService,
  ) {}

  /** Lee el enlace y propone qué columna es cada dato, sin guardar nada. */
  async preview(rawUrl: string) {
    const { fetchUrl, kind } = normalizeSourceUrl(rawUrl);
    const file = await this.download(fetchUrl);
    const preview = await this.files.preview({ buffer: file, originalname: 'fuente' });
    return { kind, ...preview };
  }

  async list(): Promise<SourceView[]> {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.contactImportSource.findMany({ where: { accountId }, orderBy: { createdAt: 'asc' } });
    return this.views(accountId, rows);
  }

  async create(input: CreateSourceInput): Promise<SourceView> {
    const scope = TenantContext.current();
    const { accountId, userId } = scope;
    if ((await this.prisma.contactImportSource.count({ where: { accountId } })) >= MAX_SOURCES) throw new BadRequestException(`Puedes tener hasta ${MAX_SOURCES} fuentes. Quita alguna para agregar otra.`);
    const { kind, fetchUrl } = normalizeSourceUrl(input.url);
    const file = await this.download(fetchUrl);
    const read = await this.files.preview({ buffer: file, originalname: 'fuente' });
    const mapping = input.mapping as ImportMapping;
    if (mapping.phone === null) throw new BadRequestException('Elige la columna del teléfono');
    const chosen = IMPORT_FIELDS.flatMap((f) => (mapping[f] === null ? [] : [mapping[f] as number]));
    if (chosen.some((i) => i >= read.columns.length)) throw new BadRequestException('Una de las columnas elegidas no existe en la fuente');
    if (new Set(chosen).size !== chosen.length) throw new BadRequestException('Cada columna solo puede usarse para un dato');

    if (input.channelId && !(await this.prisma.channelConnection.findFirst({ where: { id: input.channelId, accountId }, select: { id: true } }))) throw new BadRequestException('Elige una línea conectada de tu cuenta');
    const tag = await this.tagFor(accountId, input.name, input.tagId);
    const row = await this.prisma.contactImportSource.create({
      data: { accountId, name: input.name, url: input.url, kind, mapping: mapping as unknown as Prisma.InputJsonValue, origin: input.origin && input.origin !== 'IMPORT' ? input.origin : null, channelId: input.channelId ?? null, tagId: tag.id, createdById: userId, everyMinutes: input.everyMinutes, nextRunAt: new Date(Date.now() + input.everyMinutes * 60_000) },
    });
    await this.audit.log('contacts.source.created', 'ContactImportSource', row.id, { kind, everyMinutes: input.everyMinutes });
    // Primera lectura de una vez, para que se vea que funciona.
    const done = await this.runOne(row);
    return (await this.views(accountId, [done]))[0];
  }

  async update(id: string, input: UpdateSourceInput): Promise<SourceView> {
    const { accountId } = TenantContext.current();
    const found = await this.owned(id, accountId);
    const data: Prisma.ContactImportSourceUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.everyMinutes !== undefined) {
      data.everyMinutes = input.everyMinutes;
      data.nextRunAt = new Date(Date.now() + input.everyMinutes * 60_000);
    }
    if (input.enabled !== undefined) {
      data.enabled = input.enabled;
      // Al reactivar se empieza de cero: sin fallos acumulados y con la próxima lectura ya.
      if (input.enabled) {
        data.failures = 0;
        data.nextRunAt = new Date();
      }
    }
    const row = await this.prisma.contactImportSource.update({ where: { id: found.id }, data });
    await this.audit.log('contacts.source.updated', 'ContactImportSource', id, input);
    return (await this.views(accountId, [row]))[0];
  }

  async remove(id: string) {
    const { accountId } = TenantContext.current();
    await this.owned(id, accountId);
    await this.prisma.contactImportSource.delete({ where: { id } });
    await this.audit.log('contacts.source.removed', 'ContactImportSource', id, {});
    return { ok: true };
  }

  /** «Sincronizar ahora». */
  async runNow(id: string): Promise<SourceView> {
    const { accountId } = TenantContext.current();
    const found = await this.owned(id, accountId);
    const done = await this.runOne(found);
    return (await this.views(accountId, [done]))[0];
  }

  // ───────────── Reloj

  @Cron('* * * * *')
  async tick() {
    if (!this.enabled() || this.running) return;
    this.running = true;
    try {
      await this.runDue();
    } catch (error) {
      this.logger.error(`La sincronización de contactos falló: ${(error as Error).name}`);
    } finally {
      this.running = false;
    }
  }

  async runDue(now = new Date()) {
    const due = await this.prisma.contactImportSource.findMany({ where: { enabled: true, nextRunAt: { lte: now } }, orderBy: { nextRunAt: 'asc' }, take: PER_TICK });
    for (const source of due) {
      // Se «reclama» la fuente adelantando su próxima lectura: si hay dos procesos, solo uno la lee.
      const claimed = await this.prisma.contactImportSource.updateMany({ where: { id: source.id, nextRunAt: source.nextRunAt }, data: { nextRunAt: new Date(now.getTime() + source.everyMinutes * 60_000) } });
      if (claimed.count === 1) await this.runOne(source);
    }
  }

  /** Lee la fuente y carga los contactos con el proceso de la carga manual, a nombre de quien la creó. Guarda cómo le fue. */
  private async runOne(source: ContactImportSource): Promise<ContactImportSource> {
    const startedAt = new Date();
    try {
      const { fetchUrl } = normalizeSourceUrl(source.url);
      const buffer = await this.download(fetchUrl);
      const scope = { userId: source.createdById, accountId: source.accountId, role: 'MANAGER' as const, isPlatformAdmin: false };
      const summary = await TenantContext.run(scope, () => this.files.import({ buffer, originalname: 'fuente' }, JSON.stringify({ mapping: source.mapping, tagId: source.tagId, origin: source.origin ?? undefined, channelId: source.channelId ?? undefined })));
      return await this.prisma.contactImportSource.update({
        where: { id: source.id },
        data: { lastRunAt: startedAt, lastStatus: 'OK', lastError: null, failures: 0, lastSummary: { accepted: summary.accepted, created: summary.created, existing: summary.existing, rejectedCount: summary.rejectedCount } },
      });
    } catch (error) {
      const failures = source.failures + 1;
      const pause = failures >= MAX_FAILURES;
      this.logger.warn(`Fuente de contactos ${source.id} sin leer (${failures}): ${(error as Error).name}`);
      return await this.prisma.contactImportSource.update({
        where: { id: source.id },
        data: { lastRunAt: startedAt, lastStatus: 'ERROR', lastError: pause ? `${friendlyError(error)} Se pausó tras ${MAX_FAILURES} intentos seguidos.` : friendlyError(error), failures, ...(pause ? { enabled: false } : {}) },
      });
    }
  }

  // ───────────── Ayudas

  private async download(fetchUrl: string): Promise<Buffer> {
    const { buffer } = await fetchPublicFile(fetchUrl);
    // Se valida que se pueda leer como tabla antes de seguir (mensajes claros para archivos dañados).
    await readImportFile(buffer).catch((error) => {
      throw error instanceof ImportReadError ? new UnprocessableEntityException({ message: error.message, code: error.code }) : error;
    });
    return buffer;
  }

  private async owned(id: string, accountId: string) {
    const found = await this.prisma.contactImportSource.findFirst({ where: { id, accountId } });
    if (!found) throw new NotFoundException('La fuente no existe');
    return found;
  }

  /** La etiqueta elegida o, si no, una propia de la fuente («Fuente: nombre») para saber de dónde vino cada contacto. */
  private async tagFor(accountId: string, sourceName: string, tagId?: string) {
    if (tagId) {
      const tag = await this.prisma.tag.findFirst({ where: { id: tagId, accountId }, select: { id: true, name: true } });
      if (!tag) throw new BadRequestException('La etiqueta elegida no existe');
      return tag;
    }
    const name = `Fuente: ${sourceName}`.slice(0, 60);
    return this.prisma.tag.upsert({ where: { accountId_name: { accountId, name } }, create: { accountId, name, color: '#0d9488', category: 'origen' }, update: {}, select: { id: true, name: true } });
  }

  private async views(accountId: string, rows: ContactImportSource[]): Promise<SourceView[]> {
    const tags = await this.prisma.tag.findMany({ where: { accountId, id: { in: [...new Set(rows.map((r) => r.tagId))] } }, select: { id: true, name: true } });
    const byId = new Map(tags.map((t) => [t.id, t]));
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      url: r.url,
      kind: r.kind,
      tag: byId.get(r.tagId) ?? null,
      origin: r.origin,
      channelId: r.channelId,
      everyMinutes: r.everyMinutes,
      enabled: r.enabled,
      nextRunAt: r.nextRunAt,
      lastRunAt: r.lastRunAt,
      lastStatus: r.lastStatus,
      lastError: r.lastError,
      lastSummary: r.lastSummary,
      failures: r.failures,
    }));
  }
}

