import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { AccountRole, Presence } from '../../generated/prisma/client.js';
import { env } from '../../config/env.js';
import { MemberChangeGuards } from './member-change-guards.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { MailService } from '../../infrastructure/mail/mail.service.js';
import { PlanLimitsService } from '../plan-limits/plan-limits.service.js';
import { deAUno, MAX_CORREOS_POR_VENTANA, VENTANA_DE_CORREOS_MS } from '../../infrastructure/mail/con-tope.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
    // Con valor por defecto: las pruebas que arman el servicio a mano no necesitan pasarlo; Nest inyecta el de la app.
    private readonly guards: MemberChangeGuards = new MemberChangeGuards(),
    private readonly tenancy?: TenancyService,
    private readonly mail?: MailService,
    private readonly limits?: PlanLimitsService,
  ) {}

  /** Cómo prefiere ver la Bandeja esta persona en esta cuenta; null = sin elegir (decide el ancho de la pantalla). */
  async getViewPreferences() {
    const { userId, accountId } = TenantContext.current();
    const row = await this.prisma.userViewPreference.findUnique({
      where: { userId_accountId: { userId, accountId } },
      select: { ficha: true, menuCompacto: true },
    });
    return { ficha: row?.ficha ?? null, menuCompacto: row?.menuCompacto ?? null };
  }

  /** Guarda solo lo que llega; lo demás se queda como estaba. */
  async setViewPreferences(input: { ficha?: boolean | null; menuCompacto?: boolean | null }) {
    const { userId, accountId } = TenantContext.current();
    const changes = {
      ...(input.ficha !== undefined ? { ficha: input.ficha } : {}),
      ...(input.menuCompacto !== undefined ? { menuCompacto: input.menuCompacto } : {}),
    };
    const row = await this.prisma.userViewPreference.upsert({
      where: { userId_accountId: { userId, accountId } },
      create: { userId, accountId, ...changes },
      update: changes,
      select: { ficha: true, menuCompacto: true },
    });
    return { ficha: row.ficha ?? null, menuCompacto: row.menuCompacto ?? null };
  }

  /** Las personas activas de una cuenta con su rol (para repartir avisos, como el de una llamada que entra). */
  miembrosActivos(accountId: string): Promise<{ userId: string; role: AccountRole }[]> {
    return this.prisma.membership.findMany({ where: { accountId, isActive: true }, select: { userId: true, role: true } });
  }

  /** C2 · ¿Ya hay equipo? Otra persona activa además del dueño, o una invitación enviada que sigue vigente. */
  async hayEquipo(accountId: string): Promise<boolean> {
    const personas = await this.prisma.membership.count({ where: { accountId, isActive: true } });
    if (personas > 1) return true;
    return (await this.prisma.invitation.count({ where: { accountId, role: { not: 'OWNER' }, acceptedAt: null, expiresAt: { gt: new Date() } } })) > 0;
  }

  /** ¿Se le puede encargar trabajo? Es del equipo de esta cuenta, está activo y no es solo observador. */
  async puedeRecibirTareas(accountId: string, userId: string): Promise<boolean> {
    const member = await this.prisma.membership.findFirst({ where: { accountId, userId, isActive: true, role: { not: 'VIEWER' } }, select: { id: true } });
    return !!member;
  }

  async listMembers() {
    const { accountId } = TenantContext.current();
    const members = await this.prisma.membership.findMany({
      where: { accountId },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });
    const invitations = await this.prisma.invitation.findMany({
      where: { accountId, acceptedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, expiresAt: true },
    });
    return {
      members: members.map((m) => ({
        id: m.id,
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        presence: m.presence,
        attentionScore: m.attentionScore,
        isActive: m.isActive,
        canManageTemplates: m.canManageTemplates,
        canSendBroadcasts: m.canSendBroadcasts,
        lastSeenAt: m.lastSeenAt,
      })),
      invitations,
    };
  }

  /**
   * En las cuentas del equipo quien invita recibe el enlace y lo comparte. En las registradas solas el enlace
   * llega únicamente por correo a la persona invitada: con el registro abierto, quien invita puede ser cualquiera,
   * y con el enlace en la mano crearía un usuario con un correo que no es suyo.
   */
  async invite(email: string, role: AccountRole) {
    const { accountId, userId } = TenantContext.current();
    if (role === 'OWNER') throw new BadRequestException('Solo puede haber un propietario; invita como administrador');
    const destino = email.toLowerCase();
    // A5 · Tope de personas: cuentan las activas y las invitaciones pendientes. Reenviar la invitación de un correo que ya está
    // pendiente no suma a nadie, así que no pide cupo.
    const yaInvitado = await this.prisma.invitation.count({ where: { accountId, email: destino, acceptedAt: null, expiresAt: { gt: new Date() } } });
    if (!yaInvitado) await this.limits?.asegurarCupo(accountId, 'users');
    const porCorreo = await this.tenancy!.isSelfService(accountId);
    if (porCorreo) this.mail!.assertEnabled();
    const token = this.crypto.randomToken();
    const data = {
      accountId,
      email: destino,
      role,
      tokenHash: this.crypto.sha256(token),
      invitedById: userId,
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    };
    if (porCorreo) {
      await deAUno(this.prisma, `invitacion:${destino}`, async (tx) => {
        const recientes = await tx.invitation.count({ where: { email: destino, createdAt: { gt: new Date(Date.now() - VENTANA_DE_CORREOS_MS) } } });
        if (recientes >= MAX_CORREOS_POR_VENTANA) throw new HttpException('Ya le enviamos varias invitaciones. Espera unos minutos.', HttpStatus.TOO_MANY_REQUESTS);
        await tx.invitation.create({ data });
      });
    } else {
      await this.prisma.invitation.create({ data });
    }
    await this.audit.log('member.invited', 'Invitation', undefined, { email, role });
    await this.limits?.avisarSiToca(accountId, 'users');
    const enlace = `${env().APP_URL}/invitacion/${token}`;
    if (!porCorreo) return { inviteUrl: enlace, sentTo: null };

    const quien = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    // Sin el nombre del negocio ni otro texto libre: llega a una dirección que todavía no demostró ser de nadie.
    this.mail!.send({
      to: destino,
      subject: 'Te invitaron a un equipo en Redzy',
      parrafos: [`${quien.email} te invitó a su equipo en Redzy.`, 'El enlace vence en 7 días. Si no conoces a quien te invita, ignora este correo.'],
      enlaces: [{ texto: 'Aceptar la invitación', url: enlace }],
    });
    return { inviteUrl: null, sentTo: destino };
  }

  async updateMember(membershipId: string, input: { role?: AccountRole; isActive?: boolean; canManageTemplates?: boolean; canSendBroadcasts?: boolean }) {
    const { accountId } = TenantContext.current();
    const member = await this.prisma.membership.findFirst({ where: { id: membershipId, accountId } });
    if (!member) throw new NotFoundException('Miembro no encontrado');
    if (member.role === 'OWNER') throw new BadRequestException('No se puede cambiar al propietario');
    // R43: otros módulos pueden oponerse al cambio de cargo (hoy, difusiones programadas o en curso de esa persona).
    if (input.role !== undefined && input.role !== member.role) {
      const blocker = await this.guards.roleChangeBlocker(accountId, member.userId);
      if (blocker) throw new ConflictException(blocker);
    }
    // A5 · Volver a activar a alguien también ocupa un lugar del equipo.
    if (input.isActive === true && !member.isActive) await this.limits?.asegurarCupo(accountId, 'users');
    const data = { ...input };
    const role = data.role ?? member.role;
    // El permiso de plantillas es para quien atiende: el observador no escribe y el administrador ya lo tiene por su rol.
    if (data.canManageTemplates && role === 'VIEWER') throw new BadRequestException('El observador no puede gestionar plantillas');
    if (role === 'VIEWER' && member.canManageTemplates) data.canManageTemplates = false;
    // Igual con difusiones: el observador nunca envía, y al pasar a observador pierde el permiso.
    if (data.canSendBroadcasts && role === 'VIEWER') throw new BadRequestException('El observador no puede usar difusiones');
    if (role === 'VIEWER' && member.canSendBroadcasts) data.canSendBroadcasts = false;
    const updated = await this.prisma.membership.update({ where: { id: membershipId }, data });
    await this.audit.log('member.updated', 'Membership', membershipId, data);
    return updated;
  }

  /** ¿Este miembro activo tiene el permiso de difusiones? Lo consulta el módulo de difusiones en cada acción. */
  async canSendBroadcasts(accountId: string, userId: string): Promise<boolean> {
    const member = await this.prisma.membership.findFirst({ where: { accountId, userId, isActive: true }, select: { canSendBroadcasts: true } });
    return Boolean(member?.canSendBroadcasts);
  }

  /** El miembro activo de una cuenta (rol y permiso de difusiones), o `null` si ya no lo es. Sirve para rehacer el alcance de quien creó algo. */
  memberOf(accountId: string, userId: string) {
    return this.prisma.membership.findFirst({ where: { accountId, userId, isActive: true }, select: { role: true, canSendBroadcasts: true } });
  }

  /**
   * Miembros ACTIVOS que pueden usar difusiones: propietario y administrador siempre; gerente y asesor solo con el permiso.
   * El observador nunca. Sirve para saber a quién avisar fuera de una petición (recibe la cuenta, no usa el contexto).
   */
  membersWithBroadcastAccess(accountId: string) {
    return this.prisma.membership.findMany({
      where: { accountId, isActive: true, OR: [{ role: { in: ['OWNER', 'ADMIN'] } }, { role: { in: ['MANAGER', 'ADVISOR'] }, canSendBroadcasts: true }] },
      select: { userId: true, role: true },
    });
  }

  async setPresence(presence: Presence) {
    const { accountId, userId } = TenantContext.current();
    await this.prisma.membership.update({
      where: { accountId_userId: { accountId, userId } },
      data: { presence, lastSeenAt: new Date() },
    });
    this.realtime.toAccount(accountId, 'presence.updated', { userId, presence });
    return { presence };
  }

  /** Personas del equipo de la plataforma (administradores de plataforma), sin filtrar por cuenta: A7 les avisa del grupo de soporte. */
  async platformAdminIds(): Promise<string[]> {
    const filas = await this.prisma.user.findMany({ where: { isPlatformAdmin: true }, select: { id: true } });
    return filas.map((f) => f.id);
  }

  /** Asesores activos de la cuenta, para el reparto. */
  advisorsForRouting(accountId: string) {
    return this.prisma.membership.findMany({
      where: { accountId, isActive: true, role: { in: ['ADVISOR', 'MANAGER'] } },
      select: { userId: true, presence: true, attentionScore: true, role: true },
    });
  }

  /**
   * Miembros ACTIVOS de la cuenta, con su rol. Se puede acotar por personas y/o por roles. Para quien
   * necesita saber a quién avisar fuera de una petición (recibe la cuenta, no usa el contexto).
   */
  activeMembers(accountId: string, filter: { userIds?: string[]; roles?: AccountRole[] } = {}) {
    if (filter.userIds && filter.userIds.length === 0) return Promise.resolve([] as { userId: string; role: AccountRole }[]);
    return this.prisma.membership.findMany({
      where: {
        accountId,
        isActive: true,
        ...(filter.userIds ? { userId: { in: filter.userIds } } : {}),
        ...(filter.roles ? { role: { in: filter.roles } } : {}),
      },
      select: { userId: true, role: true },
    });
  }

  async adjustAttentionScore(accountId: string, userId: string, delta: number) {
    const m = await this.prisma.membership.findUnique({ where: { accountId_userId: { accountId, userId } } });
    if (!m) return;
    const score = Math.max(0, Math.min(100, m.attentionScore + delta));
    await this.prisma.membership.update({ where: { id: m.id }, data: { attentionScore: score } });
  }

  async namesById(accountId: string, ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids }, memberships: { some: { accountId } } },
      select: { id: true, name: true },
    });
    return new Map(users.map((u) => [u.id, u.name]));
  }
}
