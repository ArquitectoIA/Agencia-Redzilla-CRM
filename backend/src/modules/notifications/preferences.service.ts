import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { AccountRole } from '../../generated/prisma/client.js';
import { catalogForRole, checkAllowed, effectiveValue, type PreferenceDef, type PreferenceKey, type PreferenceValue } from './notification-catalog.js';

export interface PreferenceItem {
  key: PreferenceKey;
  label: string;
  options: { value: PreferenceValue; label: string }[];
  value: PreferenceValue;
  default: PreferenceValue;
}

function toItem(def: PreferenceDef, role: AccountRole, stored: string | undefined): PreferenceItem {
  return {
    key: def.key,
    label: def.label,
    options: def.options.map(({ value, label }) => ({ value, label })),
    value: effectiveValue(role, def.key, stored),
    default: def.default,
  };
}

/** Qué avisos quiere recibir cada persona. Siempre de la persona y la cuenta activas (regla 7). */
@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Los avisos que el rol de la persona puede recibir, con su valor actual. */
  async list() {
    const { accountId, userId, role } = TenantContext.current();
    const rows = await this.prisma.notificationPreference.findMany({ where: { accountId, userId }, select: { key: true, value: true } });
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    return { items: catalogForRole(role).map((def) => toItem(def, role, stored.get(def.key))) };
  }

  /** Guarda una preferencia propia. El rol decide qué claves y qué opciones se pueden elegir. */
  async set(key: string, value: string) {
    const { accountId, userId, role } = TenantContext.current();
    const allowance = checkAllowed(role, key, value);
    if (allowance === 'unknown-key') throw new BadRequestException('Ese aviso no existe');
    if (allowance === 'invalid-value') throw new BadRequestException('Ese valor no es válido para este aviso');
    if (allowance === 'forbidden') throw new ForbiddenException('Tu rol no puede elegir esa opción');
    await this.prisma.notificationPreference.upsert({
      where: { accountId_userId_key: { accountId, userId, key } },
      create: { accountId, userId, key, value },
      update: { value },
    });
    return toItem(catalogForRole(role).find((def) => def.key === key)!, role, value);
  }

  /**
   * Qué valor aplica a cada persona para un aviso, con su rol de hoy (spec A2, A5): lo guardado si el rol lo permite,
   * el valor por defecto si no hay fila, y «apagado» si el rol no puede recibir ese aviso. Se usa al enviar, fuera de
   * una petición: recibe la cuenta y las personas, no usa el contexto.
   */
  async valuesFor(accountId: string, members: { userId: string; role: AccountRole }[], key: PreferenceKey): Promise<Map<string, PreferenceValue>> {
    if (members.length === 0) return new Map();
    const rows = await this.prisma.notificationPreference.findMany({
      where: { accountId, key, userId: { in: members.map((m) => m.userId) } },
      select: { userId: true, value: true },
    });
    const stored = new Map(rows.map((row) => [row.userId, row.value]));
    return new Map(members.map((m) => [m.userId, effectiveValue(m.role, key, stored.get(m.userId))]));
  }
}
