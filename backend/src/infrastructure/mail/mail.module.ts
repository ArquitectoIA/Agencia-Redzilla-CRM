import { join } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { FileMailTransport, LogMailTransport, MailModule, SmtpTransport } from '@nestjs/mail';
import { env } from '../../config/env.js';
import { MailService } from './mail.service.js';

/** Con credenciales, SMTP (Google Workspace). Sin ellas, los correos quedan en una carpeta y no salen de la máquina. */
function transporte() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_DIR, NODE_ENV } = env();
  if (SMTP_USER && SMTP_PASSWORD) {
    return new SmtpTransport({ host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465, auth: { user: SMTP_USER, pass: SMTP_PASSWORD } });
  }
  // En producción sin credenciales `MailService.enabled` es falso y nunca se llega a enviar.
  if (NODE_ENV === 'production') return new LogMailTransport({ body: false });
  return new FileMailTransport({ directory: join(process.cwd(), MAIL_DIR), log: false });
}

/** Envío de correos de la plataforma. Global: cualquier módulo inyecta `MailService`. */
@Global()
@Module({
  imports: [MailModule.forRootAsync({ useFactory: () => ({ transport: transporte(), from: env().MAIL_FROM || env().SMTP_USER || 'Redzy <no-responder@redzy.local>' }) })],
  providers: [MailService],
  exports: [MailService],
})
export class PlatformMailModule {}
