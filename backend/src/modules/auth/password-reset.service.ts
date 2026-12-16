import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { MailService } from '../../infrastructure/mail/mail.service.js';
import { env } from '../../config/env.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import type { ResetPasswordInput } from './auth.schemas.js';
import { deAUno, MAX_CORREOS_POR_VENTANA, VENTANA_DE_CORREOS_MS } from '../../infrastructure/mail/con-tope.js';
import { findUserByEmail } from './find-user-by-email.js';

const VIGENCIA_MS = 60 * 60_000;
const ENLACE_INVALIDO = 'El enlace no es válido o ya venció. Pide uno nuevo.';

@Injectable()
export class PasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
  ) {}

  /** La respuesta es la misma exista o no el correo: no se revela quién es cliente. */
  async forgot(email: string) {
    this.mail.assertEnabled();
    const user = await this.findByEmail(email);
    if (!user) return;
    const url = await this.newLink(user.id);
    if (!url) return;
    this.mail.send({
      to: user.email,
      subject: 'Crea una contraseña nueva',
      parrafos: ['Pediste recuperar tu acceso a Redzy.', 'El enlace sirve una sola vez y vence en 1 hora. Si no fuiste tú, ignora este correo: tu contraseña sigue igual.'],
      enlaces: [{ texto: 'Crear contraseña nueva', url }],
    });
  }

  /** Alguien intentó registrarse con un correo que ya existe: se le avisa a su dueño, por correo y no en pantalla. */
  async sendAccountExists(user: { id: string; email: string }) {
    const url = await this.newLink(user.id);
    if (!url) return;
    this.mail.send({
      to: user.email,
      subject: 'Ya tienes una cuenta en Redzy',
      parrafos: ['Alguien intentó crear una cuenta con este correo, pero ya tienes una. No cambiamos nada.', 'Entra como siempre o, si olvidaste tu contraseña, crea una nueva.'],
      enlaces: [
        { texto: 'Entrar a Redzy', url: `${env().APP_URL}/login` },
        { texto: 'Crear contraseña nueva', url },
      ],
    });
  }

  findByEmail(email: string) {
    return findUserByEmail(this.prisma, email);
  }

  async reset(input: ResetPasswordInput) {
    const where = { tokenHash: this.crypto.sha256(input.token), usedAt: null, expiresAt: { gt: new Date() } };
    const found = await this.prisma.passwordReset.findFirst({ where, select: { userId: true } });
    if (!found) throw new BadRequestException(ENLACE_INVALIDO);
    const passwordHash = await this.passwords.hash(input.password);
    await this.prisma.$transaction(async (tx) => {
      // Se gasta dentro de la transacción: dos peticiones a la vez con el mismo enlace, solo una gana.
      const used = await tx.passwordReset.updateMany({ where, data: { usedAt: new Date() } });
      if (used.count !== 1) throw new BadRequestException(ENLACE_INVALIDO);
      await tx.passwordReset.updateMany({ where: { userId: found.userId, usedAt: null }, data: { usedAt: new Date() } });
      await tx.user.update({ where: { id: found.userId }, data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null } });
      // Se borran, no solo se revocan: así no hay margen de gracia y una llave vieja que reaparezca no tumba la sesión nueva.
      await tx.refreshToken.deleteMany({ where: { userId: found.userId } });
    });
    return this.auth.openSession(found.userId);
  }

  /** Enlace nuevo, o `null` si esa persona ya pidió demasiados seguidos. */
  private async newLink(userId: string): Promise<string | null> {
    const token = this.crypto.randomToken();
    const creado = await deAUno(this.prisma, `clave:${userId}`, async (tx) => {
      const recientes = await tx.passwordReset.count({ where: { userId, createdAt: { gt: new Date(Date.now() - VENTANA_DE_CORREOS_MS) } } });
      if (recientes >= MAX_CORREOS_POR_VENTANA) return false;
      await tx.passwordReset.create({ data: { userId, tokenHash: this.crypto.sha256(token), expiresAt: new Date(Date.now() + VIGENCIA_MS) } });
      return true;
    });
    if (!creado) return null;
    return `${env().APP_URL}/clave/nueva#${token}`;
  }
}
