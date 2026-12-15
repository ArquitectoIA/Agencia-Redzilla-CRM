import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { html, Mailer, type SafeHtml } from '@nestjs/mail';
import { env } from '../../config/env.js';

export interface CorreoDeRedzy {
  to: string;
  subject: string;
  /** Párrafos de texto plano. */
  parrafos: string[];
  /** Botón principal y, si hace falta, otro enlace debajo. */
  enlaces?: { texto: string; url: string }[];
}

/**
 * Único punto de salida de correos (registro, contraseña y, más adelante, recibos de pago): todos con la misma cara.
 * `send` no hace esperar a quien pide: un fallo del proveedor queda en el registro, sin la dirección ni el enlace.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly mailer: Mailer) {}

  /** En producción hacen falta las credenciales; en desarrollo los correos se escriben a una carpeta. */
  get enabled(): boolean {
    return env().NODE_ENV !== 'production' || Boolean(env().SMTP_USER && env().SMTP_PASSWORD);
  }

  assertEnabled() {
    if (!this.enabled) throw new ServiceUnavailableException('Esta opción todavía no está disponible. Escríbenos y te ayudamos.');
  }

  send(correo: CorreoDeRedzy): void {
    void this.mailer
      .send({ to: correo.to, subject: correo.subject, html: String(this.cuerpo(correo)), text: this.texto(correo) })
      .catch((e: unknown) => this.logger.error(`No se pudo enviar «${correo.subject}»: ${e instanceof Error ? e.name : 'error'}`));
  }

  private cuerpo({ parrafos, enlaces = [] }: CorreoDeRedzy): SafeHtml {
    const [principal, ...otros] = enlaces;
    return html`<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#17171a;font-size:15px;line-height:1.5">
      <p style="font-size:22px;font-weight:800;color:#e52228;margin:0 0 16px">Redzy</p>
      ${parrafos.map((p) => html`<p>${p}</p>`)}
      ${principal ? html`<p style="margin:24px 0"><a href="${principal.url}" style="background:#e52228;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:12px;display:inline-block">${principal.texto}</a></p>` : ''}
      ${otros.map((e) => html`<p><a href="${e.url}" style="color:#e52228">${e.texto}</a></p>`)}
    </div>`;
  }

  private texto({ parrafos, enlaces = [] }: CorreoDeRedzy): string {
    return [...parrafos, ...enlaces.map((e) => `${e.texto}: ${e.url}`)].join('\n\n');
  }
}
