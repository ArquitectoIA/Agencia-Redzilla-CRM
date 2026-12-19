import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

/** La ventana de bienvenida (C1) sale una sola vez por persona: aquí se anota que ya la vio. */
@Injectable()
export class BienvenidaService {
  constructor(private readonly prisma: PrismaService) {}

  /** Solo la fila de esa persona y solo si aún no tenía fecha: repetirlo no mueve la primera. */
  async marcarVista(userId: string) {
    await this.prisma.user.updateMany({ where: { id: userId, bienvenidaVistaAt: null }, data: { bienvenidaVistaAt: new Date() } });
    return { vista: true };
  }

  /** C4: el tour de bienvenida se terminó o se saltó. Mismo cuidado: solo la fila de esa persona y sin mover la primera fecha. */
  async marcarTourVisto(userId: string) {
    await this.prisma.user.updateMany({ where: { id: userId, tourVistoAt: null }, data: { tourVistoAt: new Date() } });
    return { visto: true };
  }
}
