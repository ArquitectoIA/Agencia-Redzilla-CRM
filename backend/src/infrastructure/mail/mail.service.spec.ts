import { ServiceUnavailableException } from '@nestjs/common';
import type { Mailer } from '@nestjs/mail';
import { MailService } from './mail.service.js';

const config = vi.hoisted(() => ({ NODE_ENV: 'production', SMTP_USER: '', SMTP_PASSWORD: '' }));
vi.mock('../../config/env.js', () => ({ env: () => config }));

describe('MailService', () => {
  const send = vi.fn<(m: { html: string; text: string }) => Promise<void>>().mockResolvedValue();
  const service = new MailService({ send } as unknown as Mailer);

  beforeEach(() => Object.assign(config, { NODE_ENV: 'production', SMTP_USER: '', SMTP_PASSWORD: '' }));

  it('en producción sin credenciales no está disponible y lo dice', () => {
    expect(service.enabled).toBe(false);
    expect(() => service.assertEnabled()).toThrow(ServiceUnavailableException);
  });

  it('con usuario y contraseña, o fuera de producción, sí', () => {
    Object.assign(config, { SMTP_USER: 'a@empresa.test', SMTP_PASSWORD: 'x' });
    expect(service.enabled).toBe(true);
    Object.assign(config, { NODE_ENV: 'development', SMTP_USER: '', SMTP_PASSWORD: '' });
    expect(service.enabled).toBe(true);
  });

  it('en producción, usuario sin contraseña o contraseña sin usuario no bastan', () => {
    Object.assign(config, { NODE_ENV: 'production', SMTP_USER: 'a@empresa.test', SMTP_PASSWORD: '' });
    expect(service.enabled).toBe(false);
    Object.assign(config, { SMTP_USER: '', SMTP_PASSWORD: 'x' });
    expect(service.enabled).toBe(false);
  });

  it('lo que escribe una persona entra al correo como texto, nunca como HTML', () => {
    service.send({ to: 'a@empresa.test', subject: 'Hola', parrafos: ['Cuenta de «<a href=x>Trampa</a>»'], enlaces: [{ texto: 'Entrar', url: 'https://redzy.test/login' }] });
    const correo = send.mock.lastCall![0];
    expect(correo.html).not.toContain('<a href=x>');
    expect(correo.html).toContain('&lt;a href=x&gt;');
    expect(correo.html).toContain('href="https://redzy.test/login"');
    expect(correo.text).toContain('Entrar: https://redzy.test/login');
  });

  it('un fallo del proveedor no se propaga a quien pide el correo', async () => {
    send.mockRejectedValueOnce(new Error('sin red'));
    expect(() => service.send({ to: 'a@empresa.test', subject: 'Hola', parrafos: [] })).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });
});
