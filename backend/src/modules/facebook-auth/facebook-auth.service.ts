import { randomInt, timingSafeEqual } from 'node:crypto';
import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { MailService } from '../../infrastructure/mail/mail.service.js';
import { deAUno, MAX_CORREOS_POR_VENTANA } from '../../infrastructure/mail/con-tope.js';
import { AuthService } from '../auth/auth.service.js';
import { findUserByEmail } from '../auth/find-user-by-email.js';
import { SignupService } from '../signup/signup.service.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { FacebookOAuthClient } from './facebook-oauth.client.js';
import { readFacebookProfile } from './facebook-profile.js';
import { newFlow, type FacebookFlow, type Origen } from './facebook-state.js';
import type { CodeInput, ConfirmInput } from './facebook-auth.schemas.js';

const PROVEEDOR = 'facebook';
const VIGENCIA_MS = 15 * 60_000;
const VIGENCIA_CODIGO_MS = 10 * 60_000;
const MAX_CODIGOS = 3;
const MAX_INTENTOS = 5;
const ENLACE_INVALIDO = 'El enlace no es válido o ya venció. Entra con Facebook otra vez.';
const YA_UNIDO = 'Ese correo ya está unido a otra cuenta de Facebook. Usa esa o entra con tu correo.';

/** Qué le pasó a la persona al volver de Facebook. La pantalla lo traduce a un mensaje claro. */
export type CodigoError = 'denegado' | 'no-disponible' | 'intenta-de-nuevo';

export type Vuelta = { tipo: 'sesion'; refreshToken: string } | { tipo: 'nueva'; token: string } | { tipo: 'error'; codigo: CodigoError };

const esChoqueUnico = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'P2002';

/**
 * A9 · Ingreso y registro con Facebook. A diferencia de Google, Facebook no dice si el correo está verificado: por eso nunca se
 * crea ni se une una cuenta por el correo que entrega (ni por el que escribe la persona) hasta que ponga el código de 6 dígitos
 * que llega a ese buzón. Quien ya entró antes con Facebook se reconoce por su identificador y entra sin escribir nada.
 */
@Injectable()
export class FacebookAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly facebook: FacebookOAuthClient,
    private readonly auth: AuthService,
    private readonly signup: SignupService,
    private readonly tenancy: TenancyService,
    private readonly mail: MailService,
  ) {}

  /** Empieza: a dónde mandar a la persona y lo que hay que recordar de la vuelta. `null` si Facebook no está configurado. */
  start(origen: Origen): { url: string; flow: FacebookFlow } | null {
    if (!this.facebook.isConfigured()) return null;
    const flow = newFlow(origen);
    return { flow, url: this.facebook.authorizationUrl({ state: flow.state }) };
  }

  async callback(q: { code?: string; state?: string; error?: string }, flow: FacebookFlow | null): Promise<Vuelta> {
    if (!this.facebook.isConfigured()) return { tipo: 'error', codigo: 'no-disponible' };
    // Sin la cookie de quien empezó, o con otro `state`, la vuelta no es de esta persona.
    if (!flow || !q.state || !sameText(q.state, flow.state)) return { tipo: 'error', codigo: 'intenta-de-nuevo' };
    if (q.error) return { tipo: 'error', codigo: q.error === 'access_denied' ? 'denegado' : 'intenta-de-nuevo' };
    if (!q.code) return { tipo: 'error', codigo: 'intenta-de-nuevo' };

    const perfil = readFacebookProfile(await this.facebook.fetchProfile(q.code));
    if (!perfil) return { tipo: 'error', codigo: 'intenta-de-nuevo' };

    // Ya entró antes con esta cuenta de Facebook: es esa persona, aunque su correo haya cambiado.
    const conocida = await this.prisma.authIdentity.findUnique({ where: { provider_subject: { provider: PROVEEDOR, subject: perfil.subject } }, select: { userId: true } });
    if (conocida) return this.enter(conocida.userId);

    // Primera vez: no se crea ni se une nada todavía. Se guarda lo que Facebook dijo y se pide demostrar el correo.
    const token = this.crypto.randomToken();
    // Solo se borran los vencidos: borrar los vivos de la misma persona reiniciaría los topes de códigos e intentos.
    await this.prisma.pendingFacebookSignup.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await this.prisma.pendingFacebookSignup.create({
      data: { subject: perfil.subject, name: perfil.name, facebookEmail: perfil.email, tokenHash: this.crypto.sha256(token), expiresAt: new Date(Date.now() + VIGENCIA_MS) },
    });
    return { tipo: 'nueva', token };
  }

  private async enter(userId: string): Promise<Vuelta> {
    await this.prisma.user.update({ where: { id: userId }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
    const { refreshToken } = await this.auth.openSession(userId);
    return { tipo: 'sesion', refreshToken };
  }

  /** Lo que la pantalla necesita para rellenar el correo y el nombre. */
  async pending(token: string) {
    const p = await this.findPending(token);
    return { name: p.name, email: p.facebookEmail };
  }

  /** Manda el código al correo que escribió la persona. La respuesta no dice si ese correo ya tiene cuenta. */
  async sendCode(input: CodeInput): Promise<void> {
    this.mail.assertEnabled();
    await this.findPending(input.token); // enlace inventado o vencido: se rechaza antes de tocar nada

    const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // Primero el candado del correo y luego el del enlace (siempre en ese orden): todo lo que sigue se lee y se escribe ya bajo candado,
    // así peticiones simultáneas se ven entre sí y no se saltan los topes.
    const enviar = await deAUno(this.prisma, `facebook:${input.email}`, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`facebook-enlace:${input.token}`}))`;
      const p = await tx.pendingFacebookSignup.findFirst({ where: { tokenHash: this.crypto.sha256(input.token), expiresAt: { gt: new Date() } } });
      if (!p) throw new BadRequestException(ENLACE_INVALIDO);
      const mismoCorreo = p.email === input.email;
      if (mismoCorreo && p.sends >= MAX_CODIGOS) throw new HttpException('Ya te mandamos varios códigos. Espera unos minutos y entra con Facebook otra vez.', HttpStatus.TOO_MANY_REQUESTS);
      // Que nadie llene el buzón de otra persona: tope de códigos por correo entre todos los ingresos vivos.
      const vivos = await tx.pendingFacebookSignup.aggregate({ _sum: { sends: true }, where: { email: input.email, expiresAt: { gt: new Date() }, id: { not: p.id } } });
      if ((vivos._sum.sends ?? 0) + (mismoCorreo ? p.sends : 0) >= MAX_CORREOS_POR_VENTANA) return false;
      // Cambiar de correo no borra lo ya mandado al anterior: queda una fila inerte (sin enlace ni código) que sigue contando.
      if (p.email && !mismoCorreo && p.sends > 0) {
        await tx.pendingFacebookSignup.create({
          data: { subject: p.subject, name: p.name, email: p.email, sends: p.sends, attempts: p.attempts, tokenHash: this.crypto.sha256(this.crypto.randomToken()), expiresAt: p.expiresAt },
        });
      }
      await tx.pendingFacebookSignup.update({
        where: { id: p.id },
        data: {
          email: input.email,
          businessName: input.businessName,
          codeHash: this.codeHash(input.token, codigo),
          codeExpiresAt: new Date(Date.now() + VIGENCIA_CODIGO_MS),
          // Los envíos son los de ESTE correo: al cambiar de correo se empieza de cero (lo del anterior quedó en la fila inerte).
          sends: mismoCorreo ? { increment: 1 } : 1,
          attempts: 0,
        },
      });
      return true;
    });
    if (!enviar) return;
    this.mail.send({
      to: input.email,
      subject: `Tu código de Redzy: ${codigo}`,
      parrafos: [`Tu código para entrar a Redzy con Facebook es ${codigo}.`, 'Escríbelo en la pantalla donde lo pediste. Vale 10 minutos. Si no fuiste tú, ignora este correo: nadie entra sin este código.'],
    });
  }

  /** La persona escribió el código: se crea la cuenta (verificada) o se une a la que ya tiene ese correo, y entra. */
  async confirm(input: ConfirmInput) {
    const p = await this.findPending(input.token);
    if (!p.email || !p.codeHash || !p.codeExpiresAt || !p.businessName) throw new BadRequestException('Primero pide el código a tu correo.');
    // Se cuenta el intento ANTES de comparar y en un solo paso: peticiones simultáneas no se reparten intentos de más.
    const intento = await this.prisma.pendingFacebookSignup.updateMany({ where: { id: p.id, attempts: { lt: MAX_INTENTOS } }, data: { attempts: { increment: 1 } } });
    // La fila se queda, bloqueada, hasta que venza: borrarla dejaría volver a empezar con intentos nuevos.
    if (intento.count !== 1) {
      throw new BadRequestException('Probaste demasiadas veces. Entra con Facebook otra vez.');
    }
    if (p.codeExpiresAt.getTime() <= Date.now()) throw new BadRequestException('El código venció. Pide uno nuevo.');
    if (!sameText(this.codeHash(input.token, input.code), p.codeHash)) throw new BadRequestException('Ese código no es el correcto.');

    const email = p.email;
    const existente = await findUserByEmail(this.prisma, email);
    try {
      const userId = existente ? await this.unir(existente.id, p) : await this.crear(email, p);
      return await this.auth.openSession(userId);
    } catch (e) {
      // Dos peticiones a la vez con el mismo ingreso o el mismo correo: la que pierde choca con un único de la base.
      if (esChoqueUnico(e)) throw new BadRequestException('Ya tienes una cuenta con este correo. Entra con Facebook desde el ingreso.');
      throw e;
    }
  }

  /** Ese correo ya tiene cuenta: se une la identidad de Facebook a ella (no se crea otra). */
  private async unir(userId: string, p: { id: string; subject: string; email: string | null }) {
    await this.prisma.$transaction(async (tx) => {
      // Se gasta el enlace en la misma transacción: solo una petición gana.
      const gastado = await tx.pendingFacebookSignup.deleteMany({ where: { id: p.id } });
      if (gastado.count !== 1) throw new BadRequestException(ENLACE_INVALIDO);
      // Esa cuenta ya está unida a OTRA cuenta de Facebook: no se le da acceso a quien llega ahora.
      const otra = await tx.authIdentity.findUnique({ where: { userId_provider: { userId, provider: PROVEEDOR } }, select: { subject: true } });
      if (otra && otra.subject !== p.subject) throw new BadRequestException(YA_UNIDO);
      if (!otra) await tx.authIdentity.create({ data: { userId, provider: PROVEEDOR, subject: p.subject, email: p.email! } });
      await tx.user.update({ where: { id: userId }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
    });
    return userId;
  }

  private crear(email: string, p: { id: string; subject: string; name: string; businessName: string | null }) {
    return this.tenancy.createSelfServiceAccount(
      { email, businessName: p.businessName!, passwordHash: null, ownerName: p.name },
      async (tx) => {
        const gastado = await tx.pendingFacebookSignup.deleteMany({ where: { id: p.id } });
        if (gastado.count !== 1) throw new BadRequestException(ENLACE_INVALIDO);
        // El correo quedó demostrado: un registro por correo y contraseña sin verificar de esa dirección ya no vale.
        await this.signup.descartarPendientes(tx, email);
      },
      async (tx, id) => {
        await tx.authIdentity.create({ data: { userId: id, provider: PROVEEDOR, subject: p.subject, email } });
      },
    );
  }

  private async findPending(token: string) {
    const p = await this.prisma.pendingFacebookSignup.findFirst({ where: { tokenHash: this.crypto.sha256(token), expiresAt: { gt: new Date() } } });
    if (!p) throw new BadRequestException(ENLACE_INVALIDO);
    return p;
  }

  /** El código se mezcla con la llave del enlace, que no se guarda: con la base sola no se puede adivinar ni probar. */
  private codeHash(token: string, code: string) {
    return this.crypto.sha256(`${token}:${code}`);
  }
}

/** Comparación de textos que no revela en qué letra se parecen. */
function sameText(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
