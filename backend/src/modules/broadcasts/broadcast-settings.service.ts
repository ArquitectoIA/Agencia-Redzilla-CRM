import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

export interface BroadcastSettingsValues {
  /** Días de descanso entre dos difusiones a la misma persona. */
  restDays: number;
  /** Excluir a quien tiene una conversación abierta atendida por un asesor. */
  excludeAttended: boolean;
}

/** Valores de una cuenta que nunca tocó sus ajustes (spec difusiones: 7 días de descanso). */
export const DEFAULT_BROADCAST_SETTINGS: BroadcastSettingsValues = { restDays: 7, excludeAttended: true };

/** Ajustes de difusiones de la cuenta. Los lee quien puede usar difusiones; los cambia el propietario o el administrador. */
@Injectable()
export class BroadcastSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Ajustes de una cuenta, para la pantalla y para el cálculo del público. */
  async forAccount(accountId: string): Promise<BroadcastSettingsValues> {
    const row = await this.prisma.broadcastSettings.findUnique({ where: { accountId }, select: { restDays: true, excludeAttended: true } });
    return row ?? { ...DEFAULT_BROADCAST_SETTINGS };
  }

  get() {
    return this.forAccount(TenantContext.current().accountId);
  }

  async set(changes: Partial<BroadcastSettingsValues>): Promise<BroadcastSettingsValues> {
    const { accountId } = TenantContext.current();
    const row = await this.prisma.broadcastSettings.upsert({
      where: { accountId },
      create: { accountId, ...DEFAULT_BROADCAST_SETTINGS, ...changes },
      update: changes,
      select: { restDays: true, excludeAttended: true },
    });
    await this.audit.log('broadcast_settings.updated', 'BroadcastSettings', accountId, changes);
    return row;
  }
}
