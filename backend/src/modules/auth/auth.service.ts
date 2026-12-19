import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { env } from '../../config/env.js';
import { MemberChangeGuards } from '../users/member-change-guards.js';
import { ChannelsService } from '../channels/channels.service.js';
import { SoporteService } from '../soporte/soporte.service.js';
import { PasswordService } from './password.service.js';
import { findUserByEmail } from './find-user-by-email.js';
import type { AcceptInvitationInput, LoginInput } from './auth.schemas.js';

const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_DAYS = 30;
/** Una llave recién gastada se acepta un minuto más: el celular pudo perder la respuesta de la renovación y reintenta con la vieja. */
const REFRESH_GRACE_MS = 60_000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

/** Suma a cada cuenta su número de WhatsApp conectado (el selector de cuenta del menú lo muestra junto al nombre). */
export function conTelefono<T extends { id: string }>(cuentas: T[], lineas: Map<string, { phone: string | null }>) {
  return cuentas.map((c) => ({ ...c, phone: lineas.get(c.id)?.phone ?? null }));
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
    // Con valor por defecto, como en `UsersService`: las pruebas que arman el servicio a mano no lo pasan; Nest inyecta el de la app.
    private readonly guards: MemberChangeGuards = new MemberChangeGuards(),
    private readonly channels: ChannelsService,
    // A7: el enlace del grupo de soporte de cada cuenta. Opcional para las pruebas que arman el servicio a mano.
    private readonly soporte?: SoporteService,
  ) {}

  async login(input: LoginInput) {
    const user = await findUserByEmail(this.prisma, input.email);
    await this.checkPassword(user, input.password, 'Correo o contraseña incorrectos');
    await this.prisma.user.update({
      where: { id: user!.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    return this.issueTokens(user!.id);
  }

  /** Comprueba la contraseña con el bloqueo por intentos fallidos. */
  private async checkPassword(user: { id: string; passwordHash: string | null; failedLoginAttempts: number; lockedUntil: Date | null } | null, password: string, rechazo: string) {
    // Siempre verificamos (hash ficticio si no hay usuario) antes de decidir.
    const valid = await this.passwords.verify(password, user?.passwordHash);

    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Demasiados intentos. Intenta de nuevo en unos minutos.');
    }
    if (!user || !valid) {
      if (user) {
        const attempts = user.failedLoginAttempts + 1;
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: attempts >= MAX_FAILED_ATTEMPTS ? 0 : attempts,
            lockedUntil: attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
          },
        });
      }
      throw new UnauthorizedException(rechazo);
    }
  }

  /** Rota el refresh token. Si llega uno ya usado, se revocan todos (posible robo). */
  async refresh(rawToken: string | undefined) {
    if (!rawToken) throw new UnauthorizedException('Inicia sesión de nuevo');
    const tokenHash = this.crypto.sha256(rawToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored) throw new UnauthorizedException('Inicia sesión de nuevo');
    // Reintento legítimo (respuesta perdida, dos pestañas a la vez): se renueva sin cerrar nada. Una llave vieja de verdad sí cierra todo.
    if (stored.revokedAt && Date.now() - stored.revokedAt.getTime() < REFRESH_GRACE_MS) return this.issueTokens(stored.userId);
    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Tu sesión se cerró por seguridad. Inicia sesión de nuevo.');
    }
    if (stored.expiresAt < new Date()) throw new UnauthorizedException('Tu sesión venció');

    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) throw new UnauthorizedException('Inicia sesión de nuevo');
    return this.issueTokens(stored.userId);
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.crypto.sha256(rawToken), revokedAt: null },
      // Se marca como revocada «hace rato» para que no valga el margen de gracia de la renovación.
      data: { revokedAt: new Date(Date.now() - REFRESH_GRACE_MS) },
    });
  }

  async acceptInvitation(input: AcceptInvitationInput) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: this.crypto.sha256(input.token) },
    });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date()) {
      throw new BadRequestException('La invitación no es válida o ya venció');
    }
    // Quien ya tiene usuario debe demostrar que es esa persona: el enlace lo conoce también quien invita.
    const conocido = await findUserByEmail(this.prisma, invitation.email);
    // A8 · Quien entra solo con Google no tiene contraseña que escribir: no se cuenta como intento fallido (la acercaría al bloqueo) y se le dice cómo seguir.
    if (conocido && conocido.passwordHash === null) {
      throw new UnauthorizedException('Tu cuenta entra con Google y todavía no tiene contraseña. Créala desde «Perfil» o con «¿Olvidaste tu contraseña?» y vuelve a abrir esta invitación.');
    }
    if (conocido) await this.checkPassword(conocido, input.password, 'Ya tienes una cuenta en Redzy: escribe tu contraseña de siempre para unirte.');
    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const existing = await findUserByEmail(tx, invitation.email);
      // Se creó entre la comprobación y ahora: no se abre sesión sin haber visto su contraseña.
      if (existing && existing.id !== conocido?.id) throw new ConflictException('Vuelve a intentarlo');
      const u =
        existing ??
        (await tx.user.create({ data: { email: invitation.email, name: input.name, passwordHash } }));
      // R43: aceptar una invitación a alguien que ya es miembro puede cambiarle el cargo; pasa por la misma guarda que
      // `PATCH /members/:id` (solo si el cargo cambia de verdad).
      const current = existing ? await tx.membership.findUnique({ where: { accountId_userId: { accountId: invitation.accountId, userId: existing.id } }, select: { role: true } }) : null;
      if (current && current.role !== invitation.role) {
        const blocker = await this.guards.roleChangeBlocker(invitation.accountId, existing!.id);
        if (blocker) throw new ConflictException(blocker);
      }
      await tx.membership.upsert({
        where: { accountId_userId: { accountId: invitation.accountId, userId: u.id } },
        create: { accountId: invitation.accountId, userId: u.id, role: invitation.role },
        update: { role: invitation.role, isActive: true },
      });
      await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      return u;
    });
    return this.issueTokens(user.id);
  }

  /** Perfil del usuario con sus cuentas (para el selector de cuenta y la marca). */
  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        isPlatformAdmin: true,
        bienvenidaVistaAt: true,
        tourVistoAt: true,
        // Solo para saber si tiene contraseña y si entra con Google: el hash nunca sale de aquí.
        passwordHash: true,
        identities: { select: { provider: true } },
        memberships: {
          where: { isActive: true },
          select: {
            role: true,
            account: {
              select: { id: true, name: true, slug: true, branding: true, status: true, saleLabel: true, plan: true, planVenceEl: true, planPeriodo: true, currency: true, agency: { select: { id: true, name: true, branding: true } } },
            },
          },
        },
        agencyMemberships: { select: { agency: { select: { id: true, name: true, slug: true } } } },
      },
    });
    const accounts: ((typeof user.memberships)[number]['account'] & { role: (typeof user.memberships)[number]['role']; porOperador?: boolean })[] = user.memberships.map((m) => ({ ...m.account, role: m.role }));
    // El operador entra a todas las cuentas como propietario; una agencia, a las suyas como administradora.
    const agencyIds = user.agencyMemberships.map((a) => a.agency.id);
    if (user.isPlatformAdmin || agencyIds.length) {
      const extra = await this.prisma.account.findMany({
        where: {
          id: { notIn: accounts.map((a) => a.id) },
          ...(user.isPlatformAdmin ? {} : { agencyId: { in: agencyIds } }),
        },
        select: { id: true, name: true, slug: true, branding: true, status: true, saleLabel: true, plan: true, planVenceEl: true, planPeriodo: true, currency: true, agency: { select: { id: true, name: true, branding: true } } },
        orderBy: { createdAt: 'asc' },
      });
      // G3 · `porOperador`: entra por ser del equipo de la plataforma (no es miembro), así que la web pide el motivo antes de entrar.
      accounts.push(...extra.map((a) => ({ ...a, role: (user.isPlatformAdmin ? 'OWNER' : 'ADMIN') as typeof accounts[number]['role'], porOperador: user.isPlatformAdmin })));
    }
    const lineas = await this.channels.whatsappLines(accounts.map((a) => a.id));
    const grupos = (await this.soporte?.enlacesDe(accounts.map((a) => a.id))) ?? new Map<string, string>();
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      isPlatformAdmin: user.isPlatformAdmin,
      bienvenidaVista: user.bienvenidaVistaAt !== null,
      tourVisto: user.tourVistoAt !== null,
      tienePassword: user.passwordHash !== null,
      conGoogle: user.identities.some((i) => i.provider === 'google'),
      accounts: conTelefono(accounts, lineas).map((a) => ({ ...a, grupoSoporteUrl: grupos.get(a.id) ?? null })),
      agencies: user.agencyMemberships.map((a) => a.agency),
    };
  }

  /** Abre una sesión para alguien que ya demostró quién es (enlace de un solo uso). */
  openSession(userId: string) {
    return this.issueTokens(userId);
  }

  private async issueTokens(userId: string) {
    const accessToken = await this.jwt.signAsync(
      { sub: userId },
      { secret: env().JWT_ACCESS_SECRET, expiresIn: ACCESS_TTL_SECONDS },
    );
    const refreshToken = this.crypto.randomToken(48);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.crypto.sha256(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000),
      },
    });
    return { accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS, user: await this.me(userId) };
  }
}
