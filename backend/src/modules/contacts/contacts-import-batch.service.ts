import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { IdentityService } from '../identity/identity.service.js';

/** Cuánto tiempo se puede deshacer una carga. */
export const UNDO_MINUTES = 10;
const CHUNK = 500;

export interface TransferView {
  id: string;
  kind: 'IMPORT' | 'EXPORT' | 'UNDO';
  at: Date;
  userName: string | null;
  file: string | null;
  /** Importadas, exportadas o eliminadas al deshacer. */
  count: number;
  created: number | null;
  rejected: number | null;
}

export interface ImportBatchView {
  id: string;
  created: number;
  createdAt: Date;
  expiresAt: Date;
  /** Segundos que quedan para deshacerla, medidos con el reloj del servidor (el del navegador puede ir desfasado). */
  remainingSeconds: number;
}

/** Deshacer la última carga manual: borra solo a quienes esa carga creó y todavía no tienen nada propio (chats, notas, llamadas, oportunidades ni tareas). */
@Injectable()
export class ContactsImportBatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly audit: AuditService,
  ) {}

  /** Anota una carga recién hecha. Sin contactos nuevos no hay nada que deshacer. */
  async record(personIds: string[]): Promise<ImportBatchView | null> {
    if (personIds.length === 0) return null;
    const { accountId, userId } = TenantContext.current();
    const row = await this.prisma.contactImportBatch.create({ data: { accountId, createdById: userId, personIds, created: personIds.length, createdAt: new Date() } });
    return this.view(row);
  }

  /** La carga más reciente que todavía se puede deshacer, o `null`. */
  async recent(now = new Date()): Promise<ImportBatchView | null> {
    const { accountId } = TenantContext.current();
    const row = await this.prisma.contactImportBatch.findFirst({
      where: { accountId, undoneAt: null, createdAt: { gte: new Date(now.getTime() - UNDO_MINUTES * 60_000) } },
      orderBy: { createdAt: 'desc' },
    });
    return row ? this.view(row, now) : null;
  }

  async undo(id: string, now = new Date()): Promise<{ deleted: number; kept: number }> {
    const { accountId, userId } = TenantContext.current();
    const batch = await this.prisma.contactImportBatch.findFirst({ where: { id, accountId } });
    if (!batch) throw new NotFoundException('Esa carga no existe');
    if (batch.undoneAt) throw new BadRequestException('Esa carga ya se deshizo');
    if (now.getTime() - batch.createdAt.getTime() > UNDO_MINUTES * 60_000) throw new BadRequestException(`Ya pasaron más de ${UNDO_MINUTES} minutos: la carga ya no se puede deshacer`);

    // Se marca primero: dos toques seguidos no la deshacen dos veces.
    const claimed = await this.prisma.contactImportBatch.updateMany({ where: { id, undoneAt: null }, data: { undoneAt: now } });
    if (claimed.count === 0) throw new BadRequestException('Esa carga ya se deshizo');

    let deleted = 0;
    let kept = 0;
    for (let i = 0; i < batch.personIds.length; i += CHUNK) {
      const part = batch.personIds.slice(i, i + CHUNK);
      const free = await this.prisma.person.findMany({
        where: { accountId, id: { in: part }, conversations: { none: {} }, notes: { none: {} }, calls: { none: {} }, opportunities: { none: {} }, tasks: { none: {} } },
        select: { id: true },
      });
      const existing = await this.prisma.person.count({ where: { accountId, id: { in: part } } });
      kept += existing - free.length;
      if (free.length) deleted += (await this.identity.removeMany(free.map((p) => p.id))).deleted;
    }
    await this.audit.log('contacts.import.undone', 'ContactImportBatch', id, { deleted, kept, by: userId });
    return { deleted, kept };
  }

  /** Las últimas cargas manuales, descargas y cargas deshechas de la cuenta, con quién las hizo. */
  async history(limit = 30): Promise<TransferView[]> {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.auditLog.findMany({
      where: { accountId, action: { in: ['contacts.imported', 'contacts.exported', 'contacts.import.undone'] } },
      orderBy: { createdAt: 'desc' },
      take: limit * 3, // las cargas automáticas también se anotan y se descartan aquí
    });
    const kept = rows
      .filter((r) => r.action !== 'contacts.imported' || (r.diff as { manual?: boolean } | null)?.manual === true)
      .slice(0, limit);
    const actorIds = [...new Set(kept.flatMap((r) => (r.actorId ? [r.actorId] : [])))];
    const users = actorIds.length ? await this.prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    return kept.map((r) => {
      const d = (r.diff ?? {}) as Record<string, unknown>;
      const kind = r.action === 'contacts.exported' ? 'EXPORT' : r.action === 'contacts.import.undone' ? 'UNDO' : 'IMPORT';
      return {
        id: r.id,
        kind,
        at: r.createdAt,
        userName: r.actorId ? (names.get(r.actorId) ?? null) : null,
        file: typeof d.file === 'string' ? d.file : null,
        count: kind === 'EXPORT' ? Number(d.rows ?? 0) : kind === 'UNDO' ? Number(d.deleted ?? 0) : Number(d.accepted ?? 0),
        created: kind === 'IMPORT' ? Number(d.created ?? 0) : null,
        rejected: kind === 'IMPORT' ? Number(d.rejected ?? 0) : null,
      };
    });
  }

  private view(row: { id: string; created: number; createdAt: Date }, now = new Date()): ImportBatchView {
    const expiresAt = new Date(row.createdAt.getTime() + UNDO_MINUTES * 60_000);
    return { id: row.id, created: row.created, createdAt: row.createdAt, expiresAt, remainingSeconds: Math.max(0, Math.round((expiresAt.getTime() - now.getTime()) / 1000)) };
  }
}
