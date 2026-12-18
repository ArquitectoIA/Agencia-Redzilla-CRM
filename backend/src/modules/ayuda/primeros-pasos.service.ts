import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { ChannelsService } from '../channels/channels.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { UsersService } from '../users/users.service.js';

export type PasoId = 'whatsapp' | 'ia' | 'equipo' | 'mensaje' | 'redzy';

export interface PrimerosPasos {
  /** Falso: la web no pinta nada (cuenta antigua, asesor invitado o lista ya completa). */
  visible: boolean;
  hechos: number;
  total: number;
  pasos: { id: PasoId; hecho: boolean }[];
}

const ORDEN: PasoId[] = ['whatsapp', 'ia', 'equipo', 'mensaje', 'redzy'];
const OCULTA: PrimerosPasos = { visible: false, hechos: 0, total: ORDEN.length, pasos: [] };
/** Solo quien configura la cuenta ve los pasos; un asesor o un observador invitado no. */
const configuran = (role: string) => role === 'OWNER' || role === 'ADMIN';

/** C2 · «Primeros pasos» del Resumen. Cada paso se calcula con los datos de la cuenta activa; nada se marca a mano salvo abrir la IA. */
@Injectable()
export class PrimerosPasosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: ChannelsService,
    private readonly users: UsersService,
    private readonly inbox: InboxService,
  ) {}

  async estado(): Promise<PrimerosPasos> {
    const { accountId, role } = TenantContext.current();
    if (!configuran(role)) return OCULTA;
    const cuenta = await this.prisma.account.findUnique({ where: { id: accountId }, select: { primerosPasosActivos: true, iaRevisadaAt: true } });
    if (!cuenta?.primerosPasosActivos) return OCULTA;
    const [whatsapp, equipo, mensaje] = await Promise.all([
      this.channels.tieneWhatsappReal(accountId),
      this.users.hayEquipo(accountId),
      this.inbox.hayMensajeDePersona(accountId),
    ]);
    // Mientras no exista el tour (C4), «conocer a Redzy» se cumple igual que «revisar la IA»: al abrir la pantalla de IA.
    const ia = cuenta.iaRevisadaAt !== null;
    const hecho: Record<PasoId, boolean> = { whatsapp, ia, equipo, mensaje, redzy: ia };
    const pasos = ORDEN.map((id) => ({ id, hecho: hecho[id] }));
    const hechos = pasos.filter((p) => p.hecho).length;
    return { visible: hechos < pasos.length, hechos, total: pasos.length, pasos };
  }

  /** La persona que configura abrió la pantalla de IA. Solo toca su cuenta y solo la primera vez. */
  async iaRevisada(): Promise<{ registrada: boolean }> {
    const { accountId, role } = TenantContext.current();
    if (!configuran(role)) return { registrada: false };
    await this.prisma.account.updateMany({ where: { id: accountId, iaRevisadaAt: null }, data: { iaRevisadaAt: new Date() } });
    return { registrada: true };
  }
}
