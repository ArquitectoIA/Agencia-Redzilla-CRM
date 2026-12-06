import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

/** Tope de lugares por cuenta: sobra para oficinas y sucursales y evita que la lista del diálogo crezca sin fin. */
export const MAX_SAVED_PLACES = 30;
const MAX_NAME = 60;
const MAX_ADDRESS = 500;

/** Lugares guardados de la cuenta («Oficina», «Sucursal»): los ve y los manda todo el equipo. */
@Injectable()
export class SavedPlacesService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.savedPlace.findMany({
      where: { accountId: TenantContext.current().accountId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, latitude: true, longitude: true, address: true },
    });
  }

  async create(rawName: string, latitude: number, longitude: number, rawAddress?: string) {
    const { accountId } = TenantContext.current();
    const name = rawName.trim();
    if (!name) throw new BadRequestException('Ponle un nombre al lugar');
    if (name.length > MAX_NAME) throw new BadRequestException(`El nombre no puede pasar de ${MAX_NAME} letras`);
    const address = rawAddress?.trim() || null;
    if (address && address.length > MAX_ADDRESS) throw new BadRequestException(`La dirección no puede pasar de ${MAX_ADDRESS} letras`);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new BadRequestException('Esas coordenadas no están en el mapa');
    }
    try {
      // Contar y crear van juntos bajo un candado de la cuenta: dos altas a la vez no pasan del tope.
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`saved-places:${accountId}`}))`;
        if ((await tx.savedPlace.count({ where: { accountId } })) >= MAX_SAVED_PLACES) {
          throw new BadRequestException(`Ya hay ${MAX_SAVED_PLACES} lugares guardados: borra alguno para guardar otro`);
        }
        return tx.savedPlace.create({ data: { accountId, name, latitude, longitude, address } });
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('Ya hay un lugar guardado con ese nombre');
      throw e;
    }
  }

  async remove(id: string) {
    const { count } = await this.prisma.savedPlace.deleteMany({ where: { id, accountId: TenantContext.current().accountId } });
    if (!count) throw new NotFoundException('Lugar no encontrado');
  }
}
