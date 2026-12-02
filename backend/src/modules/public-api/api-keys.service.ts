import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { generateApiKey, MAX_ACTIVE_KEYS, type ApiKeyScope } from './api-key.js';

interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

/** Vista de una llave para quien la administra: nunca lleva el secreto ni su hash. */
function toView(row: KeyRow) {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revoked: row.revokedAt !== null,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class ApiKeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Crea la llave y la devuelve completa. Es la única vez que se puede ver. */
  async create(input: { name: string; scopes: ApiKeyScope[]; expiresAt?: Date }) {
    const { accountId, userId } = TenantContext.current();
    const active = await this.prisma.apiKey.count({
      where: { accountId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    });
    // El tope es de orden práctico: dos creaciones simultáneas podrían pasar justo por encima.
    if (active >= MAX_ACTIVE_KEYS) {
      throw new BadRequestException(`La cuenta ya tiene ${MAX_ACTIVE_KEYS} llaves activas. Revoca alguna antes de crear otra.`);
    }

    const generated = generateApiKey();
    const row = await this.prisma.apiKey.create({
      data: {
        accountId,
        name: input.name,
        prefix: generated.prefix,
        keyHash: generated.hash,
        scopes: input.scopes,
        createdById: userId,
        expiresAt: input.expiresAt ?? null,
      },
    });
    await this.audit.log('api_key.created', 'ApiKey', row.id, { name: row.name, scopes: row.scopes, prefix: row.prefix });
    return { ...toView(row), key: generated.key };
  }

  async list() {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.apiKey.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, prefix: true, scopes: true, lastUsedAt: true, expiresAt: true, revokedAt: true, createdAt: true },
    });
    return rows.map(toView);
  }

  /** Revoca la llave. Revocar una ya revocada no falla ni repite la auditoría. */
  async revoke(id: string) {
    const { accountId } = TenantContext.current();
    const row = await this.prisma.apiKey.findFirst({ where: { id, accountId } });
    if (!row) throw new NotFoundException('Llave no encontrada');
    if (row.revokedAt) return toView(row);

    const revoked = await this.prisma.apiKey.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    await this.audit.log('api_key.revoked', 'ApiKey', row.id, { name: row.name, prefix: row.prefix });
    return toView(revoked);
  }
}
