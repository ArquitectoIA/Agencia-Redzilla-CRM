import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { AuthService } from '../auth/auth.service.js';
import { findUserByEmail } from '../auth/find-user-by-email.js';
import { SignupService } from '../signup/signup.service.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { GoogleOAuthClient } from './google-oauth.client.js';
import { readGoogleClaims, type GoogleIdentity } from './google-claims.js';
import { challengeOf, newFlow, type GoogleFlow, type Origen } from './google-state.js';
import type { CompleteInput } from './google-auth.schemas.js';

const PROVEEDOR = 'google';
const VIGENCIA_MS = 15 * 60_000;
const ENLACE_INVALIDO = 'El enlace no es válido o ya venció. Entra con Google otra vez.';

/** Qué le pasó a la persona al volver de Google. La pantalla lo traduce a un mensaje claro. */
export type CodigoError = 'denegado' | 'no-disponible' | 'intenta-de-nuevo' | 'correo-sin-verificar' | 'otra-cuenta';

export type Vuelta = { tipo: 'sesion'; refreshToken: string } | { tipo: 'nueva'; token: string } | { tipo: 'error'; codigo: CodigoError };

/**
 * A8 · Ingreso y registro con Google. La cuenta se une por el identificador de Google (`sub`) y, si es la primera vez,
 * por el correo —solo si Google lo da por verificado—, sin distinguir mayúsculas. Quien no tiene cuenta escribe el nombre de
 * su negocio antes de que se cree: el correo ya está verificado, así que no se manda ningún correo de confirmación.
 */
@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly google: GoogleOAuthClient,
    private readonly auth: AuthService,
    private readonly signup: SignupService,
    private readonly tenancy: TenancyService,
  ) {}

  /** Empieza: devuelve a dónde mandar a la persona y lo que hay que recordar de la vuelta. `null` si Google no está configurado. */
  start(origen: Origen): { url: string; flow: GoogleFlow } | null {
    if (!this.google.isConfigured()) return null;
    const flow = newFlow(origen);
    return { flow, url: this.google.authorizationUrl({ state: flow.state, nonce: flow.nonce, challenge: challengeOf(flow.verifier) }) };
  }

  async callback(q: { code?: string; state?: string; error?: string }, flow: GoogleFlow | null): Promise<Vuelta> {
    if (!this.google.isConfigured()) return { tipo: 'error', codigo: 'no-disponible' };
    // Sin la cookie de quien empezó, o con otro `state`, la vuelta no es de esta persona.
    if (!flow || !q.state || !sameText(q.state, flow.state)) return { tipo: 'error', codigo: 'intenta-de-nuevo' };
    if (q.error) return { tipo: 'error', codigo: q.error === 'access_denied' ? 'denegado' : 'intenta-de-nuevo' };
    if (!q.code) return { tipo: 'error', codigo: 'intenta-de-nuevo' };

    const payload = await this.google.exchange(q.code, flow.verifier);
    const leido = readGoogleClaims(payload, { clientId: this.google.clientId, nonce: flow.nonce, issuers: this.google.issuers });
    if (!leido.ok) return { tipo: 'error', codigo: leido.error === 'correo-sin-verificar' ? 'correo-sin-verificar' : 'intenta-de-nuevo' };
    return this.resolve(leido.identity);
  }

  private async resolve(g: GoogleIdentity): Promise<Vuelta> {
    // 1. Ya entró antes con esta cuenta de Google: es esa persona, aunque su correo haya cambiado.
    const conocida = await this.prisma.authIdentity.findUnique({ where: { provider_subject: { provider: PROVEEDOR, subject: g.subject } }, select: { userId: true } });
    if (conocida) return this.enter(conocida.userId);

    // 2. Ese correo ya tiene cuenta en Redzy: entra a esa, no se crea otra.
    const existente = await findUserByEmail(this.prisma, g.email);
    if (existente) {
      // Ya está unida a OTRA cuenta de Google (el correo cambió de dueño): no se le da acceso a quien llega ahora.
      const otra = await this.prisma.authIdentity.findUnique({ where: { userId_provider: { userId: existente.id, provider: PROVEEDOR } }, select: { id: true } });
      if (otra) return { tipo: 'error', codigo: 'otra-cuenta' };
      try {
        await this.prisma.authIdentity.create({ data: { userId: existente.id, provider: PROVEEDOR, subject: g.subject, email: g.email } });
      } catch {
        // Dos vueltas a la vez: la otra ya la unió.
        const ya = await this.prisma.authIdentity.findUnique({ where: { provider_subject: { provider: PROVEEDOR, subject: g.subject } }, select: { userId: true } });
        if (ya?.userId !== existente.id) return { tipo: 'error', codigo: 'intenta-de-nuevo' };
      }
      return this.enter(existente.id);
    }

    // 3. Persona nueva: se guarda lo que Google dijo y se le pide el nombre del negocio.
    const token = this.crypto.randomToken();
    await this.prisma.pendingGoogleSignup.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { subject: g.subject }] } });
    await this.prisma.pendingGoogleSignup.create({
      data: { subject: g.subject, email: g.email, name: g.name, tokenHash: this.crypto.sha256(token), expiresAt: new Date(Date.now() + VIGENCIA_MS) },
    });
    return { tipo: 'nueva', token };
  }

  private async enter(userId: string): Promise<Vuelta> {
    await this.prisma.user.update({ where: { id: userId }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
    const { refreshToken } = await this.auth.openSession(userId);
    return { tipo: 'sesion', refreshToken };
  }

  /** Lo que la pantalla del nombre del negocio necesita para rellenar el campo. */
  async pending(token: string) {
    const p = await this.findPending(token);
    return { name: p.name, email: p.email };
  }

  /** La persona escribió el nombre de su negocio: se crea la cuenta, ya verificada, y entra. */
  async complete(input: CompleteInput) {
    const p = await this.findPending(input.token);
    // Se creó una cuenta con ese correo mientras tanto: que entre con Google desde el ingreso, que la une.
    if (await findUserByEmail(this.prisma, p.email)) throw new BadRequestException('Ya tienes una cuenta con este correo. Entra con Google desde el ingreso.');
    const userId = await this.tenancy
      .createSelfServiceAccount(
      { email: p.email, businessName: input.businessName, passwordHash: null, ownerName: p.name },
      async (tx) => {
        // Se gasta el enlace en la misma transacción que crea la cuenta: solo una petición gana.
        const gastado = await tx.pendingGoogleSignup.deleteMany({ where: { id: p.id } });
        if (gastado.count !== 1) throw new BadRequestException(ENLACE_INVALIDO);
        // Google demostró el correo: un registro por correo y contraseña sin verificar de esa dirección ya no vale.
        await this.signup.descartarPendientes(tx, p.email);
      },
      async (tx, id) => {
        await tx.authIdentity.create({ data: { userId: id, provider: PROVEEDOR, subject: p.subject, email: p.email } });
      },
    )
      // Dos peticiones a la vez con el mismo correo: la que pierde choca con el único de la base y recibe lo mismo que quien llega tarde.
      .catch((e: unknown) => {
        if (typeof e === 'object' && e && (e as { code?: unknown }).code === 'P2002') throw new BadRequestException('Ya tienes una cuenta con este correo. Entra con Google desde el ingreso.');
        throw e;
      });
    return this.auth.openSession(userId);
  }

  private async findPending(token: string) {
    const p = await this.prisma.pendingGoogleSignup.findFirst({ where: { tokenHash: this.crypto.sha256(token), expiresAt: { gt: new Date() } } });
    if (!p) throw new BadRequestException(ENLACE_INVALIDO);
    return p;
  }
}

/** Comparación de textos que no revela en qué letra se parecen. */
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
