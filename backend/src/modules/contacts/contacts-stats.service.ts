import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { personWhere } from '../identity/person-filter.js';

/** `settings.mode = 'COEXISTENCE'` marca el número en coexistencia; todo lo demás es la API de WhatsApp Business. */
export function whatsappMode(settings: unknown): 'API' | 'COEXISTENCE' {
  return (settings as { mode?: string } | null)?.mode === 'COEXISTENCE' ? 'COEXISTENCE' : 'API';
}

/** Cifras de la parte de arriba de Contactos: sobre toda la base que la persona puede ver, sin los filtros de la lista. */
@Injectable()
export class ContactsStatsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `channelId`: las cifras de una sola línea. */
  async summary(channelId?: string) {
    const scope = TenantContext.current();
    const base = personWhere(scope, { channelId });
    const count = (extra: object) => this.prisma.person.count({ where: { ...base, AND: [...(Array.isArray(base.AND) ? base.AND : []), extra] } });

    const [total, channels] = await Promise.all([
      count({}),
      this.prisma.channelConnection.findMany({
        where: { accountId: scope.accountId, status: 'CONNECTED' },
        select: { id: true, type: true, name: true, displayIdentifier: true, settings: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    // Cuántos contactos ha tenido cada línea (para las pestañas de la lista).
    const perChannel = await Promise.all(channels.map((c) => this.prisma.person.count({ where: personWhere(scope, { channelId: c.id }) })));
    return {
      total,
      // Cómo está conectado cada WhatsApp: por la API oficial (lo normal) o en coexistencia con la app del teléfono.
      channels: channels.map(({ settings, ...c }, i) => ({ ...c, total: perChannel[i], mode: c.type === 'WHATSAPP' ? whatsappMode(settings) : null })),
    };
  }
}
