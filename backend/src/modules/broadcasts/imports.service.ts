import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext, isAdvisorScoped } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { IdentityService, type ImportRejection } from '../identity/identity.service.js';
import { normalizePhone } from '../identity/phone.js';
import { TagsService } from '../tags/tags.service.js';
import { UsersService } from '../users/users.service.js';
import { ImportRateLimiter } from './import-rate.js';
import { ImportReadError, cleanValue, readImportFile } from './import-reader.js';

/** Cuántas rechazadas se devuelven con su fila y motivo; el total siempre viene aparte. */
export const REJECTED_LIST_CAP = 500;
/** Cuánto tiempo se guardan las filas de una carga (R24). */
export const IMPORT_ROWS_TTL_DAYS = 30;
const INSERT_CHUNK = 500;
const PURGE_CHUNK = 5000;

export const confirmSchema = z.object({
  phoneColumn: z.string().min(1).max(1000),
  nameColumn: z.string().min(1).max(1000).optional(),
});
export type ConfirmInput = z.infer<typeof confirmSchema>;

export interface IncomingImportFile {
  buffer: Buffer;
  originalname: string;
}

export interface ImportConfirmation {
  importId: string;
  accepted: number;
  /** Cuántas filas se rechazaron en total. */
  rejectedCount: number;
  /** Las primeras rechazadas (hasta el tope), con su número de fila (1 = la primera fila de datos) y el motivo. */
  rejected: { row: number; reason: ImportRejection }[];
  /** `true` si hubo más rechazadas que las de la lista. */
  truncated: boolean;
  tag: { id: string; name: string };
}

const unprocessable = (code: string, message: string) => new UnprocessableEntityException({ message, code });

/** Un nombre de archivo para mostrar: sin carpeta, sin caracteres de control y de largo acotado. */
function displayName(raw: string): string {
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8'); // el navegador manda UTF-8 y la librería lo lee como latin1
  const base = cleanValue(utf8.split(/[\\/]/).pop() ?? '').trim();
  return (base || 'archivo').slice(0, 120);
}

/** Valor de una columna de una fila guardada: solo llaves propias (los títulos vienen del archivo, no se confía en ellos). */
const cell = (data: unknown, column: string): string => {
  if (!data || typeof data !== 'object' || !Object.hasOwn(data, column)) return '';
  const value = (data as Record<string, unknown>)[column];
  return typeof value === 'string' ? value : '';
};

/**
 * La carga de contactos desde un archivo (T16): `read` lee y guarda las filas sin confirmar; `confirm` convierte las filas en
 * contactos (con `identity.importContacts`), las deja con su persona y las etiqueta. El archivo no se guarda (R23, R24).
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly tags: TagsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly rate: ImportRateLimiter,
  ) {}

  /** La carga que quien pregunta puede usar: de su cuenta y, si es asesor, subida por él. Si no, responde como si no existiera. */
  private async findVisible(importId: string) {
    const scope = TenantContext.current();
    const found = await this.prisma.contactImport.findFirst({ where: { id: importId, accountId: scope.accountId, ...(isAdvisorScoped(scope) ? { uploadedById: scope.userId } : {}) } });
    if (!found) throw new NotFoundException('Carga no encontrada');
    return found;
  }

  async read(file: IncomingImportFile | undefined) {
    const { accountId, userId } = TenantContext.current();
    await this.rate.hit('read');
    if (!file?.buffer?.length) throw unprocessable('FILE_EMPTY', 'Elige un archivo de Excel (.xlsx) o CSV.');
    let parsed;
    try {
      parsed = await readImportFile(new Uint8Array(file.buffer.buffer, file.buffer.byteOffset, file.buffer.byteLength));
    } catch (e) {
      if (e instanceof ImportReadError) throw unprocessable(e.code, e.message);
      throw e;
    }
    const { columns, rows } = parsed;
    const fileName = displayName(file.originalname);
    const created = await this.prisma.$transaction(async (tx) => {
      const imp = await tx.contactImport.create({ data: { accountId, fileName, columns, uploadedById: userId }, select: { id: true } });
      for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
        const part = rows.slice(i, i + INSERT_CHUNK);
        // Por SQL y no por Prisma: al guardar un objeto Prisma suelta una llave llamada «__proto__». Aquí los títulos viven como
        // llaves propias de un objeto (`Object.fromEntries`), se escriben como texto JSON y la base los guarda tal cual.
        const datas = part.map((values) => JSON.stringify(Object.fromEntries(columns.map((c, k) => [c, values[k] ?? '']))));
        await tx.$executeRaw`
          INSERT INTO "ContactImportRow" ("id", "accountId", "importId", "rowNumber", "data")
          SELECT v.id, ${accountId}, ${imp.id}, v.n, v.d::jsonb
          FROM unnest(${part.map(() => randomUUID())}::text[], ${part.map((_, j) => i + j + 1)}::int[], ${datas}::text[]) AS v(id, n, d)`;
      }
      return imp;
    }, { timeout: 60_000 });
    const phone = parsed.suggestedPhoneColumn === null ? undefined : columns[parsed.suggestedPhoneColumn];
    const name = columns.find((c) => c !== phone && /^\s*(nombres?|name|nombre completo|cliente|contacto)\s*$/i.test(c));
    return {
      importId: created.id,
      fileName,
      columns,
      sample: parsed.sample,
      rows: rows.length,
      suggested: { ...(phone !== undefined ? { phoneColumn: phone } : {}), ...(name !== undefined ? { nameColumn: name } : {}) },
    };
  }

  async confirm(importId: string, input: ConfirmInput): Promise<ImportConfirmation> {
    const scope = TenantContext.current();
    const { accountId, userId } = scope;
    await this.rate.hit('confirm');
    const imp = await this.findVisible(importId);
    if (imp.confirmedAt) return this.stored(imp);

    const columns = z.array(z.string()).parse(imp.columns);
    if (!columns.includes(input.phoneColumn)) throw unprocessable('COLUMN_NOT_FOUND', 'La columna de teléfono no está en el archivo.');
    if (input.nameColumn !== undefined && !columns.includes(input.nameColumn)) throw unprocessable('COLUMN_NOT_FOUND', 'La columna de nombre no está en el archivo.');
    if (input.nameColumn === input.phoneColumn) throw unprocessable('COLUMN_REPEATED', 'La columna de nombre y la de teléfono deben ser distintas.');

    const tag = await this.ensureTag(imp);
    const rows = await this.prisma.contactImportRow.findMany({ where: { accountId, importId }, orderBy: { rowNumber: 'asc' }, select: { rowNumber: true, data: true } });

    // Un asesor, o una carga subida por un asesor, solo alcanza a los contactos de ese asesor (M18).
    const uploader = await this.users.memberOf(accountId, imp.uploadedById);
    const restrictOwnerId = isAdvisorScoped(scope) ? userId : uploader?.role === 'ADVISOR' ? imp.uploadedById : undefined;
    const { results } = await this.identity.importContacts(
      accountId,
      rows.map((r) => ({ row: r.rowNumber, phone: cell(r.data, input.phoneColumn), name: input.nameColumn === undefined ? undefined : cell(r.data, input.nameColumn) })),
      { ownerId: imp.uploadedById, tagId: tag.id, restrictOwnerId },
    );

    const accepted = results.filter((r) => r.personId);
    // Una sola sentencia con valores en parámetros: la persona de cada fila aceptada.
    for (let i = 0; i < accepted.length; i += PURGE_CHUNK) {
      const part = accepted.slice(i, i + PURGE_CHUNK);
      await this.prisma.$executeRaw`
        UPDATE "ContactImportRow" AS r SET "personId" = v.pid
        FROM unnest(${part.map((a) => a.personId!)}::text[], ${part.map((a) => a.row)}::int[]) AS v(pid, rn)
        WHERE r."importId" = ${importId} AND r."accountId" = ${accountId} AND r."rowNumber" = v.rn`;
    }

    const rejectedCount = results.length - accepted.length;
    const won = await this.prisma.contactImport.updateMany({
      where: { id: importId, accountId, confirmedAt: null },
      data: { accepted: accepted.length, rejected: rejectedCount, phoneColumn: input.phoneColumn, nameColumn: input.nameColumn ?? null, tagId: tag.id, confirmedAt: new Date() },
    });
    if (!won.count) return this.stored(await this.findVisible(importId)); // otra confirmación llegó primero: mismo resultado
    // R6/R25: cantidades y motivos, nunca teléfonos ni nombres.
    const reasons = { NO_PHONE: 0, DUPLICATE: 0, NOT_LOADED: 0 };
    for (const r of results) if (r.reason) reasons[r.reason]++;
    await this.audit.logFor(accountId, userId, 'contact_import.confirmed', 'ContactImport', importId, {
      accepted: accepted.length,
      rejected: rejectedCount,
      created: results.filter((r) => r.created).length,
      reasons,
      tagId: tag.id,
    });
    const list = results.flatMap((r) => (r.reason ? [{ row: r.row, reason: r.reason }] : []));
    return { importId, accepted: accepted.length, rejectedCount, rejected: list.slice(0, REJECTED_LIST_CAP), truncated: list.length > REJECTED_LIST_CAP, tag: { id: tag.id, name: tag.name } };
  }

  /** La etiqueta de la carga: una por carga, con nombre único; si ya se creó en un intento anterior se reutiliza. */
  private async ensureTag(imp: { id: string; accountId: string; fileName: string; tagId: string | null }): Promise<{ id: string; name: string }> {
    if (imp.tagId) {
      const existing = await this.prisma.tag.findFirst({ where: { id: imp.tagId, accountId: imp.accountId }, select: { id: true, name: true } });
      if (existing) return existing;
    }
    const day = new Date().toISOString().slice(0, 10);
    const base = imp.fileName.replace(/\.(xlsx|csv)$/i, '').slice(0, 60);
    const tag = await this.tags.create({ name: `Carga ${base} ${day} #${imp.id.slice(-5)}` });
    const claimed = await this.prisma.contactImport.updateMany({ where: { id: imp.id, accountId: imp.accountId, tagId: null }, data: { tagId: tag.id } });
    if (claimed.count) return { id: tag.id, name: tag.name };
    // Otra confirmación a la vez ya fijó la suya: esa vale y la que sobra se quita.
    await this.tags.remove(tag.id);
    const fixed = await this.prisma.contactImport.findFirstOrThrow({ where: { id: imp.id, accountId: imp.accountId }, select: { tagId: true } });
    return this.prisma.tag.findFirstOrThrow({ where: { id: fixed.tagId!, accountId: imp.accountId }, select: { id: true, name: true } });
  }

  /** El resultado de una carga ya confirmada, sin tocar nada. Los motivos se deducen de las filas guardadas. */
  private async stored(imp: { id: string; accountId: string; accepted: number; rejected: number; phoneColumn: string | null; tagId: string | null }): Promise<ImportConfirmation> {
    const rows = await this.prisma.contactImportRow.findMany({ where: { accountId: imp.accountId, importId: imp.id }, orderBy: { rowNumber: 'asc' }, select: { rowNumber: true, personId: true, data: true } });
    const seen = new Set<string>();
    const list: { row: number; reason: ImportRejection }[] = [];
    for (const r of rows) {
      const raw = cell(r.data, imp.phoneColumn ?? '').trim();
      const phone = raw ? normalizePhone(raw) : null;
      let reason: ImportRejection = 'NOT_LOADED';
      if (!raw) reason = 'NO_PHONE';
      else if (phone && seen.has(phone)) reason = 'DUPLICATE';
      if (phone) seen.add(phone);
      if (!r.personId) list.push({ row: r.rowNumber, reason });
    }
    const tag = imp.tagId ? await this.prisma.tag.findFirst({ where: { id: imp.tagId, accountId: imp.accountId }, select: { id: true, name: true } }) : null;
    return { importId: imp.id, accepted: imp.accepted, rejectedCount: imp.rejected, rejected: list.slice(0, REJECTED_LIST_CAP), truncated: list.length > REJECTED_LIST_CAP, tag: tag ?? { id: imp.tagId ?? '', name: '' } };
  }

  /**
   * R24 con R41: borra las filas de las cargas de más de 30 días, salvo las de una carga que una difusión programada todavía
   * usa. Conserva la ficha de la carga (cantidades y etiqueta). Devuelve cuántas filas borró.
   */
  async purgeOldRows(now = new Date(), opts: { accountIds?: string[] } = {}): Promise<number> {
    const scope: Prisma.BroadcastWhereInput = opts.accountIds ? { accountId: { in: opts.accountIds } } : {};
    const scheduled = await this.prisma.broadcast.findMany({ where: { status: 'SCHEDULED', ...scope }, select: { audience: true } });
    const inUse = scheduled.flatMap((b) => {
      const id = (b.audience as { importId?: unknown } | null)?.importId;
      return typeof id === 'string' ? [id] : [];
    });
    const where: Prisma.ContactImportRowWhereInput = {
      createdAt: { lt: new Date(now.getTime() - IMPORT_ROWS_TTL_DAYS * 86_400_000) },
      ...(inUse.length ? { importId: { notIn: inUse } } : {}),
      ...(opts.accountIds ? { accountId: { in: opts.accountIds } } : {}),
    };
    let total = 0;
    for (;;) {
      const ids = await this.prisma.contactImportRow.findMany({ where, select: { id: true }, take: PURGE_CHUNK });
      if (!ids.length) return total;
      total += (await this.prisma.contactImportRow.deleteMany({ where: { id: { in: ids.map((r) => r.id) } } })).count;
    }
  }
}
