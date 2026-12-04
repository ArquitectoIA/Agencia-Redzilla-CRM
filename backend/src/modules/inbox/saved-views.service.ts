import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

/** Tope de vistas por persona: sobra para el trabajo diario y evita que la barra se vuelva una lista infinita. */
export const MAX_SAVED_VIEWS = 20;
const MAX_NAME = 40;
const MAX_VALUE = 80;
/** «etiqueta» puede llevar varias ids de 25 letras separadas por coma (hasta 20, como el filtro de la bandeja). */
const MAX_VALUE_ETIQUETA = 20 * 25 + 19;

/** Filtros de la bandeja que una vista puede recordar, en el orden en que se escriben en la dirección. */
const FILTER_KEYS = ['vista', 'canal', 'responsable', 'etiqueta', 'q', 'orden', 'archivadas', 'bloqueados'] as const;

/**
 * Deja solo los filtros de la bandeja, en orden fijo. Lo demás (sesión, parámetros ajenos) nunca se guarda: lo que se
 * guarda se vuelve a poner en la dirección de la pantalla, así que no puede traer nada que no sea un filtro.
 */
export function cleanViewQuery(raw: string): string {
  const params = new URLSearchParams(raw.replace(/^\?/, ''));
  const clean = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (!value) continue;
    if (value.length > (key === 'etiqueta' ? MAX_VALUE_ETIQUETA : MAX_VALUE)) throw new BadRequestException(`El filtro «${key}» es demasiado largo`);
    clean.set(key, value);
  }
  return clean.toString();
}

/** Vistas guardadas de la bandeja: personales, no las comparte ni las borra nadie más. */
@Injectable()
export class SavedViewsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    const { accountId, userId } = TenantContext.current();
    return this.prisma.savedView.findMany({ where: { accountId, userId }, orderBy: { createdAt: 'asc' } });
  }

  async create(rawName: string, rawQuery: string) {
    const { accountId, userId } = TenantContext.current();
    const name = rawName.trim();
    if (!name) throw new BadRequestException('Ponle un nombre a la vista');
    if (name.length > MAX_NAME) throw new BadRequestException(`El nombre no puede pasar de ${MAX_NAME} letras`);
    const query = cleanViewQuery(rawQuery);
    try {
      // Contar y crear van juntos bajo un candado por persona: dos peticiones a la vez no pasan del tope.
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`saved-views:${accountId}:${userId}`}))`;
        if ((await tx.savedView.count({ where: { accountId, userId } })) >= MAX_SAVED_VIEWS) {
          throw new BadRequestException(`Ya tienes ${MAX_SAVED_VIEWS} vistas guardadas: borra alguna para guardar otra`);
        }
        return tx.savedView.create({ data: { accountId, userId, name, query } });
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('Ya tienes una vista con ese nombre');
      throw e;
    }
  }

  async remove(id: string) {
    const { accountId, userId } = TenantContext.current();
    const { count } = await this.prisma.savedView.deleteMany({ where: { id, accountId, userId } });
    if (!count) throw new NotFoundException('Vista no encontrada');
  }
}
