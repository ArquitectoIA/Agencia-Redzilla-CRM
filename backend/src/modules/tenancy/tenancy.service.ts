import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { PasswordService } from '../auth/password.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { CreateAccountInput, CreateAgencyInput, UpdateAccountSettingsInput } from './tenancy.schemas.js';
import { AccountBootstrapService, createAccountDefaults } from './account-bootstrap.service.js';
import { findUserByEmail } from '../auth/find-user-by-email.js';
import { ChannelsService } from '../channels/channels.service.js';
import { diaDeLaPrueba, periodoDePago, vencimientoDePrueba } from './suscripcion.js';
import { estaBloqueada, planVencido } from './cuenta-bloqueada.js';
import { estadoDeCuenta } from './estado-de-cuenta.js';

/** Agencia de las cuentas que se registran solas, aparte de la del equipo: sus miembros entrarían como administradores. */
const AGENCIA_DE_REGISTRO = { slug: 'registro-publico', name: 'Redzy · Registro público', branding: { primaryColor: '#E52228', productName: 'Redzy' } };

/** «Tienda La Ñapa» → «tienda-la-napa». */
function identificadorDe(nombre: string) {
  const base = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base.length >= 3 ? base : `negocio-${base}`.replace(/-+$/, '');
}

@Injectable()
export class TenancyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly bootstrap: AccountBootstrapService,
    private readonly channels: ChannelsService,
  ) {}

  // ───────────── Panel central (operador de plataforma) ─────────────

  async listAgencies() {
    const agencies = await this.prisma.agency.findMany({
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { accounts: true } } },
    });
    return agencies.map(({ _count, ...a }) => ({ ...a, accountCount: _count.accounts }));
  }

  async createAgency(input: CreateAgencyInput, actorId: string) {
    await this.ensureSlugFree('agency', input.slug);
    const agency = await this.prisma.agency.create({
      data: { name: input.name, slug: input.slug, branding: input.branding as Prisma.InputJsonValue },
    });
    await this.audit.logPlatform(actorId, 'agency.created', 'Agency', agency.id, undefined, { name: input.name });
    return agency;
  }

  /** ¿La cuenta la creó alguien solo, desde el registro público? */
  async isSelfService(accountId: string): Promise<boolean> {
    return (await this.prisma.account.count({ where: { id: accountId, agency: { slug: AGENCIA_DE_REGISTRO.slug } } })) > 0;
  }

  /** Nombre y plan de unas cuentas (para quien necesita mostrarlas sin tocar la tabla: soporte, A7). */
  nombresDe(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([] as { id: string; name: string; plan: string }[]);
    return this.prisma.account.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, plan: true } });
  }

  async existe(accountId: string): Promise<boolean> {
    return (await this.prisma.account.count({ where: { id: accountId } })) > 0;
  }

  async listAccounts(agencyId?: string) {
    const since = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const accounts = await this.prisma.account.findMany({
      where: agencyId ? { agencyId } : undefined,
      orderBy: { createdAt: 'asc' },
      include: {
        agency: { select: { id: true, name: true } },
        _count: { select: { memberships: true, persons: true, conversations: true, channels: true } },
      },
    });
    const spend = await this.prisma.aiUsage.groupBy({
      by: ['accountId'],
      where: { createdAt: { gte: since } },
      _sum: { costUsd: true },
    });
    const spendByAccount = new Map(spend.map((s) => [s.accountId, Number(s._sum.costUsd ?? 0)]));
    // Cómo conecta WhatsApp cada cuenta (API oficial o coexistencia), por el servicio del módulo de canales.
    const lines = await this.channels.whatsappLines(accounts.map((a) => a.id));
    const ahora = new Date();
    return accounts.map(({ _count, ...a }) => ({
      ...a,
      // A6 · Estado y días que le quedan, calculados aquí: la web solo los muestra.
      ...estadoDeCuenta(a, ahora),
      counts: _count,
      whatsappModes: lines.get(a.id)?.modes ?? [],
      aiSpendMonthUsd: spendByAccount.get(a.id) ?? 0,
    }));
  }

  async createAccount(input: CreateAccountInput, actorId: string) {
    await this.ensureSlugFree('account', input.slug);
    const result = await this.prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        // Toda cuenta nueva empieza en DEMO gratuita por 5 días (A2); vencida, queda suspendida hasta elegir un plan y pagar.
        data: { agencyId: input.agencyId, name: input.name, slug: input.slug, niche: input.niche, plan: 'Demo', planVenceEl: vencimientoDePrueba(new Date()), primerosPasosActivos: true },
      });
      let invitationToken: string | undefined;
      if (input.ownerPassword) {
        const existing = await findUserByEmail(tx, input.ownerEmail);
        const user =
          existing ??
          (await tx.user.create({
            data: {
              email: input.ownerEmail,
              name: input.ownerName,
              passwordHash: await this.passwords.hash(input.ownerPassword),
            },
          }));
        await tx.membership.create({ data: { accountId: account.id, userId: user.id, role: 'OWNER' } });
      } else {
        invitationToken = this.crypto.randomToken();
        await tx.invitation.create({
          data: {
            accountId: account.id,
            email: input.ownerEmail,
            role: 'OWNER',
            tokenHash: this.crypto.sha256(invitationToken),
            invitedById: TenantContext.maybe()?.userId ?? 'platform',
            expiresAt: new Date(Date.now() + 7 * 86_400_000),
          },
        });
      }
      return { account, invitationToken };
    });
    await this.bootstrap.bootstrap(result.account.id);
    await this.audit.logPlatform(actorId, 'account.created', 'Account', result.account.id, undefined, { name: input.name });
    return result;
  }

  /**
   * Cuenta creada por su propio dueño (registro público; más adelante, Google y Facebook). Es el único punto de entrada
   * de una cuenta nueva sin operador. `antes` corre en la misma transacción y puede abortarla.
   */
  async createSelfServiceAccount(
    owner: { email: string; businessName: string; passwordHash: string | null; /** Nombre de la persona; sin él, se usa el del negocio. */ ownerName?: string },
    antes: (tx: Prisma.TransactionClient) => Promise<void>,
    /** Se corre en la misma transacción, con la persona ya creada (A8: guarda con qué cuenta de Google entra). */
    despues?: (tx: Prisma.TransactionClient, userId: string) => Promise<void>,
  ) {
    const { account, userId } = await this.prisma.$transaction(async (tx) => {
      await antes(tx);
      const agency = await tx.agency.upsert({ where: { slug: AGENCIA_DE_REGISTRO.slug }, create: AGENCIA_DE_REGISTRO, update: {} });
      const base = identificadorDe(owner.businessName);
      // Siempre con sufijo: dos negocios con el mismo nombre no chocan.
      const slug = `${base}-${this.crypto.sha256(this.crypto.randomToken()).slice(0, 6)}`;
      const account = await tx.account.create({
        data: { agencyId: agency.id, name: owner.businessName, slug, plan: 'Demo', planVenceEl: vencimientoDePrueba(new Date()), primerosPasosActivos: true },
      });
      const user = await tx.user.create({ data: { email: owner.email, name: owner.ownerName ?? owner.businessName, passwordHash: owner.passwordHash } });
      await tx.membership.create({ data: { accountId: account.id, userId: user.id, role: 'OWNER' } });
      await createAccountDefaults(tx, account.id);
      await despues?.(tx, user.id);
      return { account, userId: user.id };
    }, { timeout: 15_000 });
    await this.audit.logFor(account.id, userId, 'account.self_registered', 'Account', account.id, { name: owner.businessName });
    return userId;
  }

  /**
   * A2 · Cuentas en prueba a las que hoy les toca el aviso del día 4 o del día 5 y que aún no lo recibieron. Cada aviso se reclama
   * con un cambio condicionado (`pruebaAvisoDia < día`): si dos procesos corren a la vez, solo uno gana y el otro no avisa. Se llama
   * desde un reloj, sin petición: no usa el contexto de la cuenta y cada cuenta se toca solo por su propio id.
   */
  async reclamarAvisosDePrueba(ahora: Date): Promise<{ accountId: string; dia: number }[]> {
    const cuentas = await this.prisma.account.findMany({
      where: { status: 'ACTIVE', planVenceEl: { gt: ahora }, plan: { contains: 'demo', mode: 'insensitive' } },
      select: { id: true, plan: true, planVenceEl: true, pruebaAvisoDia: true },
    });
    const reclamados: { accountId: string; dia: number }[] = [];
    for (const c of cuentas) {
      if (c.plan.trim().toLowerCase() !== 'demo') continue;
      const dia = diaDeLaPrueba(c.planVenceEl, ahora);
      if (dia === null || dia < 4 || dia <= c.pruebaAvisoDia) continue;
      const { count } = await this.prisma.account.updateMany({ where: { id: c.id, pruebaAvisoDia: { lt: dia } }, data: { pruebaAvisoDia: dia } });
      if (count === 1) reclamados.push({ accountId: c.id, dia });
    }
    return reclamados;
  }

  /** ¿Puede la cuenta enviar o responder por su cuenta (IA, flujos, secuencias, difusiones)? Falso si está suspendida, bloqueada por falta de pago (A4) o ya no existe. */
  async canSendAutomatically(accountId: string, ahora = new Date()): Promise<boolean> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId }, select: { status: true, planVenceEl: true } });
    return account?.status === 'ACTIVE' && !planVencido(account.planVenceEl, ahora);
  }

  /** A4 · ¿Venció sin pago? La única respuesta del servidor: el resto de módulos pregunta aquí. */
  async estaBloqueada(accountId: string, ahora = new Date()): Promise<boolean> {
    return estaBloqueada(this.prisma, accountId, ahora);
  }

  /** A6 · La cuenta con lo que hace falta para decidir una acción; 404 si no existe. */
  private async cuentaParaAccion(accountId: string) {
    const cuenta = await this.prisma.account.findUnique({ where: { id: accountId }, select: { id: true, status: true, plan: true, planVenceEl: true } });
    if (!cuenta) throw new NotFoundException('No encontramos esa empresa');
    return cuenta;
  }

  /**
   * A6 · Suspender a mano: corta la app del equipo y la API pública (no es el bloqueo por falta de pago de A4). Guarda quién, qué
   * cuenta y por qué, porque las rutas del operador no llevan cuenta en el contexto y la auditoría general no los pondría.
   */
  async suspenderCuenta(accountId: string, motivo: string, actorId: string) {
    const cuenta = await this.cuentaParaAccion(accountId);
    if (cuenta.status === 'SUSPENDED') throw new ConflictException('La empresa ya está suspendida');
    const actualizada = await this.prisma.account.update({ where: { id: accountId }, data: { status: 'SUSPENDED' } });
    await this.audit.logPlatform(actorId, 'account.suspended', 'Account', accountId, accountId, { motivo });
    return actualizada;
  }

  /** A6 · Alarga la prueba de una cuenta Demo: cuenta desde la fecha de corte que le queda, o desde hoy si ya venció. */
  async extenderPrueba(accountId: string, dias: number, motivo: string, actorId: string, ahora = new Date()) {
    const cuenta = await this.cuentaParaAccion(accountId);
    if (cuenta.plan.trim().toLowerCase() !== 'demo') throw new BadRequestException('Solo se extiende la prueba de una empresa en plan Demo');
    if (cuenta.status === 'SUSPENDED') throw new BadRequestException('La empresa está suspendida: actívala primero');
    const desde = cuenta.planVenceEl && cuenta.planVenceEl.getTime() > ahora.getTime() ? cuenta.planVenceEl : ahora;
    const hasta = new Date(desde.getTime() + dias * 86_400_000);
    const actualizada = await this.prisma.account.update({ where: { id: accountId }, data: { planVenceEl: hasta, pruebaAvisoDia: 0 } });
    await this.audit.logPlatform(actorId, 'account.trial_extended', 'Account', accountId, accountId, { motivo, dias, hasta: hasta.toISOString() });
    return actualizada;
  }

  /**
   * A6 · Activar a mano: deja la cuenta activa y al día hasta la fecha escrita (mediodía UTC, para que no cambie de día según la
   * zona horaria). Una Demo pasa a «Básico», como con un pago; una vencida reinicia el plazo de sus difusiones detenidas.
   */
  async activarCuenta(accountId: string, hasta: string, motivo: string, actorId: string, ahora = new Date()) {
    const cuenta = await this.cuentaParaAccion(accountId);
    const planVenceEl = new Date(`${hasta}T12:00:00.000Z`);
    const maximo = new Date(ahora);
    maximo.setUTCFullYear(maximo.getUTCFullYear() + 3);
    if (planVenceEl.getTime() <= ahora.getTime()) throw new BadRequestException('La fecha tiene que ser posterior a hoy');
    if (planVenceEl.getTime() > maximo.getTime()) throw new BadRequestException('La fecha no puede pasar de 3 años');
    const estadoAntes = estadoDeCuenta(cuenta, ahora).estado;
    const plan = cuenta.plan.trim().toLowerCase() === 'demo' ? 'Básico' : cuenta.plan;
    const actualizada = await this.prisma.account.update({ where: { id: accountId }, data: { status: 'ACTIVE', plan, planVenceEl, pruebaAvisoDia: 0 } });
    if (planVencido(cuenta.planVenceEl, ahora)) await this.prisma.broadcast.updateMany({ where: { accountId, status: 'SENDING' }, data: { startedAt: ahora } });
    await this.audit.logPlatform(actorId, 'account.activated', 'Account', accountId, accountId, { motivo, hasta, plan, estadoAntes, venciaAntes: cuenta.planVenceEl ? cuenta.planVenceEl.toISOString() : null });
    return actualizada;
  }

  async setAccountPlan(accountId: string, plan: string, actorId: string) {
    const account = await this.prisma.account.update({ where: { id: accountId }, data: { plan } });
    await this.audit.logPlatform(actorId, 'account.plan_changed', 'Account', accountId, undefined, { plan });
    return account;
  }

  /** Fecha de corte del plan (mediodía UTC, para que no cambie de día según la zona horaria). Null la quita. */
  async setAccountPlanDue(accountId: string, vence: string | null, actorId: string) {
    const planVenceEl = vence ? new Date(`${vence}T12:00:00.000Z`) : null;
    const account = await this.prisma.account.update({ where: { id: accountId }, data: { planVenceEl, pruebaAvisoDia: 0 } });
    await this.audit.logPlatform(actorId, 'account.plan_due_changed', 'Account', accountId, undefined, { vence });
    return account;
  }

  async setAccountPlanPeriod(accountId: string, periodo: string, actorId: string) {
    const account = await this.prisma.account.update({ where: { id: accountId }, data: { planPeriodo: periodo } });
    await this.audit.logPlatform(actorId, 'account.plan_period_changed', 'Account', accountId, undefined, { periodo });
    return account;
  }

  /**
   * A3 · Un pago de suscripción confirmado: deja el plan al día por `meses` (la demo pasa a «Básico»). Lo llama el módulo de
   * cobro solo con el aviso de Bold ya verificado. Devuelve el plan y el periodo que quedaron.
   */
  async extendSubscription(accountId: string, meses: number, ahora = new Date()) {
    const cuenta = await this.prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { plan: true, planVenceEl: true } });
    const periodo = periodoDePago(cuenta, meses, ahora);
    await this.prisma.account.update({ where: { id: accountId }, data: { plan: periodo.plan, planVenceEl: periodo.hasta, planPeriodo: 'MENSUAL' } });
    // A4 · Si estaba bloqueada, las difusiones que quedaron detenidas empiezan de nuevo su día de plazo: el cierre por falta de avance no las da por fallidas al pagar.
    if (planVencido(cuenta.planVenceEl, ahora)) await this.prisma.broadcast.updateMany({ where: { accountId, status: 'SENDING' }, data: { startedAt: ahora } });
    await this.audit.logFor(accountId, null, 'account.subscription_paid', 'Account', accountId, { plan: periodo.plan, hasta: periodo.hasta.toISOString(), meses });
    return { ...periodo, eraDemo: cuenta.plan !== periodo.plan };
  }

  async setAgencyStatus(agencyId: string, status: 'ACTIVE' | 'SUSPENDED', actorId: string) {
    const agency = await this.prisma.agency.update({ where: { id: agencyId }, data: { status } });
    await this.audit.logPlatform(actorId, 'agency.status_changed', 'Agency', agencyId, undefined, { status });
    return agency;
  }

  /**
   * G3 · Entrar a ver una cuenta: pide el motivo y queda anotado con quién entró. El servidor (AccountGuard) no deja pasar al operador
   * que no es miembro de la cuenta sin esta anotación reciente.
   */
  async entrarACuenta(accountId: string, motivo: string, actorId: string) {
    const cuenta = await this.cuentaParaAccion(accountId);
    await this.audit.logPlatform(actorId, 'account.entered', 'Account', accountId, undefined, { motivo });
    return { id: cuenta.id, ok: true };
  }

  /** G3 · Las personas del equipo de Redzy (para filtrar la consulta por persona). */
  equipoDeLaPlataforma() {
    return this.prisma.user.findMany({ where: { isPlatformAdmin: true }, select: { id: true, name: true, email: true }, orderBy: { name: 'asc' } });
  }

  /** G3 · Nombre y correo de unas personas, para mostrar quién hizo cada cosa sin tocar la tabla desde otro módulo. */
  async nombresDePersonas(ids: string[]) {
    if (ids.length === 0) return [] as { id: string; name: string; email: string }[];
    return this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } });
  }

  // ───────────── Ajustes de la cuenta activa ─────────────

  getCurrentAccount() {
    return this.prisma.account.findUniqueOrThrow({
      where: { id: TenantContext.current().accountId },
      include: { agency: { select: { id: true, name: true, branding: true } } },
    });
  }

  async updateCurrentAccount(input: UpdateAccountSettingsInput) {
    const { accountId } = TenantContext.current();
    const updated = await this.prisma.account.update({
      where: { id: accountId },
      data: { ...input, branding: input.branding as Prisma.InputJsonValue | undefined },
    });
    await this.audit.log('account.settings_updated', 'Account', accountId, input);
    return updated;
  }

  private async ensureSlugFree(kind: 'agency' | 'account', slug: string) {
    const taken =
      kind === 'agency'
        ? await this.prisma.agency.count({ where: { slug } })
        : await this.prisma.account.count({ where: { slug } });
    if (taken) throw new ConflictException('Ese identificador ya está en uso');
  }
}
