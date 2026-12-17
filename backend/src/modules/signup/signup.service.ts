import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { MailService } from '../../infrastructure/mail/mail.service.js';
import { env } from '../../config/env.js';
import { AuthService } from '../auth/auth.service.js';
import { PasswordService } from '../auth/password.service.js';
import { deAUno, MAX_CORREOS_POR_VENTANA, VENTANA_DE_CORREOS_MS } from '../../infrastructure/mail/con-tope.js';
import { PasswordResetService } from '../auth/password-reset.service.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import type { RegisterInput, VerifyInput } from './signup.schemas.js';

const VIGENCIA_MS = 24 * 60 * 60_000;
const ENLACE_INVALIDO = 'El enlace no es válido o ya venció. Crea tu cuenta otra vez para recibir uno nuevo.';

/**
 * Registro público. La cuenta no existe hasta que se abre el enlace: cada registro pendiente guarda su propio nombre y
 * contraseña, así que un segundo registro con el mismo correo no pisa lo que la persona escribió en el primero.
 */
@Injectable()
export class SignupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
    private readonly resets: PasswordResetService,
    private readonly tenancy: TenancyService,
  ) {}

  /** La respuesta es la misma exista o no el correo. */
  async register(input: RegisterInput) {
    this.mail.assertEnabled();
    // Siempre se calcula el hash: así el tiempo de respuesta tampoco delata si el correo existe.
    const passwordHash = await this.passwords.hash(input.password);
    const existing = await this.resets.findByEmail(input.email);
    if (existing) return this.resets.sendAccountExists(existing);

    const ahora = Date.now();
    await this.prisma.pendingSignup.deleteMany({ where: { expiresAt: { lt: new Date(ahora) } } });
    const token = this.crypto.randomToken();
    const creado = await deAUno(this.prisma, `registro:${input.email}`, async (tx) => {
      const recientes = await tx.pendingSignup.count({ where: { email: input.email, createdAt: { gt: new Date(ahora - VENTANA_DE_CORREOS_MS) } } });
      if (recientes >= MAX_CORREOS_POR_VENTANA) return false;
      await tx.pendingSignup.create({
        data: { email: input.email, businessName: input.businessName, passwordHash, tokenHash: this.crypto.sha256(token), expiresAt: new Date(ahora + VIGENCIA_MS) },
      });
      return true;
    });
    if (!creado) return;
    // Sin nada escrito por quien pide: el correo llega a una dirección que todavía no demostró ser suya.
    this.mail.send({
      to: input.email,
      subject: 'Verifica tu correo para entrar a Redzy',
      parrafos: ['Alguien pidió crear una cuenta en Redzy con este correo.', 'Toca el botón y escribe la contraseña que elegiste. El enlace sirve una sola vez y vence en 24 horas. Si no fuiste tú, ignora este correo.'],
      enlaces: [{ texto: 'Verificar mi correo', url: `${env().APP_URL}/registro/verificar#${token}` }],
    });
  }

  /** A8 · Alguien demostró el correo entrando con Google: sus registros pendientes de ese correo ya no valen. */
  async descartarPendientes(tx: Prisma.TransactionClient, email: string) {
    await tx.pendingSignup.deleteMany({ where: { email } });
  }

  /** El enlace prueba que el buzón es suyo; la contraseña, que fue esa persona quien pidió la cuenta. */
  async verify(input: VerifyInput) {
    const pending = await this.prisma.pendingSignup.findFirst({ where: { tokenHash: this.crypto.sha256(input.token), expiresAt: { gt: new Date() } } });
    if (!pending) throw new BadRequestException(ENLACE_INVALIDO);
    if (!(await this.passwords.verify(input.password, pending.passwordHash))) {
      throw new BadRequestException('Esa no es la contraseña que elegiste al crear la cuenta. Si no la recuerdas, pide otro enlace.');
    }
    if (await this.resets.findByEmail(pending.email)) throw new BadRequestException('Ya tienes una cuenta con este correo. Entra con tu contraseña.');

    const userId = await this.tenancy.createSelfServiceAccount(
      { email: pending.email, businessName: pending.businessName, passwordHash: pending.passwordHash },
      // Se gasta el enlace en la misma transacción que crea la cuenta: solo una petición gana.
      async (tx) => {
        const spent = await tx.pendingSignup.deleteMany({ where: { id: pending.id } });
        if (spent.count !== 1) throw new BadRequestException(ENLACE_INVALIDO);
        await tx.pendingSignup.deleteMany({ where: { email: pending.email } });
      },
    );
    return this.auth.openSession(userId);
  }
}
