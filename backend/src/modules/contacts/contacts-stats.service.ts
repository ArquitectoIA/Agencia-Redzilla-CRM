import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { personWhere } from '../identity/person-filter.js';

/** `settings.mode = 'COEXISTENCE'` marca el número en coexistencia; todo lo demás es la API de WhatsApp Business. */
export function whatsappMode(settings: unknown): 'API' | 'COEXISTENCE' {
  return (settings as { mode?: string } | null)?.mode === 'COEXISTENCE' ? 'COEXISTENCE' : 'API';
}

const DAY = 24 * 60 * 60 * 1000;

/** Cifras de la parte de arriba de Contactos: sobre toda la base que la persona puede ver, sin los filtros de la lista. */
@Injectable()
export class ContactsStatsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `channelId`: las cifras de una sola línea (los asesores y los canales siguen siendo de toda la cuenta). */
  async summary(channelId?: string, now = new Date()) {
    const scope = TenantContext.current();
    const base = personWhere(scope, { channelId });
    const count = (extra: object) => this.prisma.person.count({ where: { ...base, AND: [...(Array.isArray(base.AND) ? base.AND : []), extra] } });
    const since = (days: number) => new Date(now.getTime() - days * DAY);

    const [total, metaAds7, metaAdsPrev7, advisors, channels] = await Promise.all([
      count({}),
      count({ source: 'META_AD', createdAt: { gte: since(7) } }),
      count({ source: 'META_AD', createdAt: { gte: since(14), lt: since(7) } }),
      // Personas del equipo a quienes se les puede asignar un contacto (activas y que no sean observadoras).
      this.prisma.membership.count({ where: { accountId: scope.accountId, isActive: true, role: { not: 'VIEWER' } } }),
      this.prisma.channelConnection.findMany({
        where: { accountId: scope.accountId, status: 'CONNECTED' },
        select: { id: true, type: true, name: true, displayIdentifier: true, settings: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      total,
      metaAds7,
      metaAdsPrev7,
      advisors,
      // Cómo está conectado cada WhatsApp: por la API oficial (lo normal) o en coexistencia con la app del teléfono.
      channels: channels.map(({ settings, ...c }) => ({ ...c, mode: c.type === 'WHATSAPP' ? whatsappMode(settings) : null })),
    };
  }
}
