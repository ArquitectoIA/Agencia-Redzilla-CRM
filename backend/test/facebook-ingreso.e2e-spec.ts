/**
 * A9 · Ingreso con Facebook. Facebook se reemplaza por uno falso: no sale ninguna petición a Internet.
 * Contra la base de pruebas; los correos se guardan en memoria. Lo central: ninguna cuenta se crea ni se une sin el código
 * de 6 dígitos que llega al buzón, porque Facebook no dice si el correo está verificado.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { env } from '../src/config/env.js';
import { FacebookOAuthClient } from '../src/modules/facebook-auth/facebook-oauth.client.js';

const marca = `a9-${Date.now().toString(36)}`;
const correoDe = (n: string) => `${marca}-${n}@facebook-ingreso.test`;

/** El «Facebook» de la prueba: guarda qué perfil entrega cada código. */
class FacebookFalso {
  configurado = true;
  readonly clientId = '123456';
  readonly perfiles = new Map<string, Record<string, unknown> | null>();
  isConfigured() { return this.configurado; }
  get redirectUri() { return `${env().APP_URL}/api/auth/facebook/callback`; }
  authorizationUrl(p: { state: string }) {
    return `https://facebook.test/dialog/oauth?${new URLSearchParams({ ...p, client_id: this.clientId, redirect_uri: this.redirectUri, scope: 'public_profile,email', response_type: 'code' })}`;
  }
  async fetchProfile(code: string) { return this.perfiles.get(code) ?? null; }
}

describe('Ingreso con Facebook (A9)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const facebook = new FacebookFalso();
  const buzon = new InMemoryMailTransport();
  let ip = 0;
  let codigo = 0;
  // Los identificadores de Facebook no se repiten entre corridas: si no, el de una vuelta anterior reconocería a otra persona.
  let idFb = Date.now() * 100;

  const desde = () => `10.9.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`;
  const post = (ruta: string, cuerpo: object, ipDe = desde()) => request(app.getHttpServer()).post(`/api${ruta}`).set('x-forwarded-for', ipDe).send(cuerpo);
  const get = (ruta: string, ipDe = desde()) => request(app.getHttpServer()).get(`/api${ruta}`).set('x-forwarded-for', ipDe);
  const cookieDe = (res: request.Response, nombre: string) => ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []).find((c) => c.startsWith(`${nombre}=`));

  async function empezar(origen = 'login') {
    const res = await get(`/auth/facebook/start?from=${origen}`).expect(302);
    const url = new URL(res.headers.location!);
    return { url, state: url.searchParams.get('state')!, cookie: cookieDe(res, 'redzy_facebook')!.split(';')[0]! };
  }

  /** Facebook devuelve a la persona con `perfil`. */
  async function volver(perfil: Record<string, unknown> | null, extra: { state?: string; sinCookie?: boolean; origen?: string; query?: Record<string, string> } = {}) {
    const inicio = await empezar(extra.origen);
    const code = `codigo-${codigo++}`;
    facebook.perfiles.set(code, perfil);
    const q = new URLSearchParams({ code, state: extra.state ?? inicio.state, ...extra.query });
    const req = get(`/auth/facebook/callback?${q}`);
    if (!extra.sinCookie) req.set('cookie', inicio.cookie);
    return req;
  }

  const persona = (n: string, extra: Record<string, unknown> = {}) => ({ id: String(idFb++), name: `Persona ${n}`, email: correoDe(n), ...extra });
  const tokenDe = (res: request.Response) => new URL(res.headers.location!).hash.slice(1);
  const ultimoCodigo = async (email: string) => {
    await vi.waitFor(() => expect(buzon.filter({ to: email }).length).toBeGreaterThanOrEqual(1), { timeout: 5000 });
    return /\b(\d{6})\b/.exec(buzon.filter({ to: email }).at(-1)!.text ?? '')![1]!;
  };
  /** Primer ingreso: vuelve de Facebook y deja el enlace listo para pedir el código. */
  async function pendiente(n: string, extra: Record<string, unknown> = {}) {
    const perfil = persona(n, extra);
    const res = await volver(perfil);
    expect(res.status).toBe(302);
    return { perfil, token: tokenDe(res) };
  }
  /** De punta a punta: cuenta nueva con Facebook. Devuelve la sesión. */
  async function crearCuenta(n: string, negocio = `Negocio ${n}`, email = correoDe(n)) {
    const { perfil, token } = await pendiente(n);
    const antes = buzon.filter({ to: email }).length;
    await post('/auth/facebook/code', { token, email, businessName: negocio }).expect(200);
    await vi.waitFor(() => expect(buzon.filter({ to: email }).length).toBeGreaterThan(antes), { timeout: 5000 });
    const code = await ultimoCodigo(email);
    const res = await post('/auth/facebook/confirm', { token, code }).expect(200);
    return { perfil, email, token: res.body.accessToken as string, user: res.body.user, cookie: res.headers['set-cookie'] as unknown as string[] };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport).useValue(buzon)
      .overrideProvider(FacebookOAuthClient).useValue(facebook)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', 1);
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    const usuarios = await prisma.user.findMany({ where: { email: { startsWith: marca, mode: 'insensitive' } }, select: { id: true, memberships: { where: { role: 'OWNER' }, select: { accountId: true } } } });
    // Solo las cuentas que esta prueba creó (dueñas); la persona que se sumó a una cuenta de siembra sale de ella sin tocarla.
    const cuentas = usuarios.flatMap((u) => u.memberships.map((m) => m.accountId));
    await prisma.invitation.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.aiAgentConfig.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.stage.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.account.deleteMany({ where: { id: { in: cuentas } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { email: { startsWith: marca, mode: 'insensitive' } } }).catch(() => undefined);
    await prisma.pendingSignup.deleteMany({ where: { email: { startsWith: marca, mode: 'insensitive' } } });
    await prisma.pendingFacebookSignup.deleteMany({ where: { OR: [{ name: { startsWith: 'Persona ' } }, { email: { startsWith: marca } }] } });
    await app.close();
  });

  describe('la ida', () => {
    it('manda a Facebook con state y pide solo nombre y correo; recuerda lo mismo en una cookie que solo lee el servidor', async () => {
      const res = await get('/auth/facebook/start?from=registro').expect(302);
      const url = new URL(res.headers.location!);
      expect(url.origin).toBe('https://facebook.test');
      expect(url.searchParams.get('scope')).toBe('public_profile,email');
      expect(url.searchParams.get('redirect_uri')).toBe(`${env().APP_URL}/api/auth/facebook/callback`);
      const cookie = cookieDe(res, 'redzy_facebook')!;
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/api/auth/facebook');
      expect(decodeURIComponent(cookie)).toContain(url.searchParams.get('state')!);
      expect((await empezar()).state).not.toBe(url.searchParams.get('state'));
    });

    it('«from» solo acepta las pantallas de Redzy: no hay forma de pedir otro destino', async () => {
      await get('/auth/facebook/start?from=https://evil.example').expect(400);
      await get('/auth/facebook/start?from=//evil.example').expect(400);
    });

    it('sin la aplicación de Meta configurada, vuelve al ingreso con un aviso claro', async () => {
      facebook.configurado = false;
      try {
        const res = await get('/auth/facebook/start?from=login').expect(302);
        expect(res.headers.location).toBe(`${env().APP_URL}/login?facebook=no-disponible`);
        expect(cookieDe(res, 'redzy_facebook')).toBeUndefined();
      } finally {
        facebook.configurado = true;
      }
    });
  });

  describe('la vuelta', () => {
    it('sin la cookie de quien empezó no entra nadie ni se guarda nada', async () => {
      const antes = await prisma.pendingFacebookSignup.count();
      const res = await volver(persona('sin-cookie'), { sinCookie: true });
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?facebook=intenta-de-nuevo`);
      expect(cookieDe(res, 'redzy_rt')).toBeUndefined();
      expect(await prisma.pendingFacebookSignup.count()).toBe(antes);
    });

    it('con un «state» que no es el suyo no entra', async () => {
      const res = await volver(persona('otro-state'), { state: 'a'.repeat(43) });
      expect(res.headers.location).toBe(`${env().APP_URL}/login?facebook=intenta-de-nuevo`);
      expect(await prisma.pendingFacebookSignup.count({ where: { email: correoDe('otro-state') } })).toBe(0);
    });

    it('si Facebook no acepta el código, o no entrega perfil, avisa y no entra', async () => {
      const res = await volver(null);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?facebook=intenta-de-nuevo`);
      expect((await volver({ name: 'Sin id' })).headers.location).toBe(`${env().APP_URL}/login?facebook=intenta-de-nuevo`);
    });

    it('si la persona niega el permiso, vuelve a la pantalla de donde salió con un mensaje claro', async () => {
      const inicio = await empezar('registro');
      const res = await get(`/auth/facebook/callback?error=access_denied&error_reason=user_denied&state=${inicio.state}`).set('cookie', inicio.cookie).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/registro?facebook=denegado`);
      expect(cookieDe(res, 'redzy_facebook')).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('la cookie de la ida se borra también cuando la vuelta sale bien', async () => {
      const res = await volver(persona('cookie-ok'));
      expect(res.status).toBe(302);
      expect(cookieDe(res, 'redzy_facebook')).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('la vuelta siempre termina en una pantalla de Redzy, venga lo que venga en la dirección', async () => {
      const malas = { redirect: 'https://evil.example', next: 'https://evil.example', from: 'https://evil.example', redirect_uri: '//evil.example' };
      for (const res of [await volver(persona('destino-1'), { query: malas }), await volver(null, { query: malas })]) {
        expect(res.status).toBe(302);
        expect(res.headers.location!.startsWith(`${env().APP_URL}/`)).toBe(true);
        expect(res.headers.location).not.toContain('evil');
      }
    });
  });

  describe('primer ingreso: nada se crea ni se une sin el código', () => {
    it('la primera vez solo guarda lo que Facebook dijo: no hay cuenta, ni sesión, ni unión', async () => {
      const { perfil, token } = await pendiente('primera');
      expect(token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
      expect(await prisma.user.count({ where: { email: perfil.email as string } })).toBe(0);
      expect(await prisma.authIdentity.count({ where: { provider: 'facebook', subject: perfil.id as string } })).toBe(0);
      const res = await volver(persona('primera-b'));
      expect(cookieDe(res, 'redzy_rt')).toBeUndefined();
      expect(await post('/auth/facebook/pending', { token }).expect(200).then((r) => r.body)).toEqual({ name: 'Persona primera', email: perfil.email });
    });

    it('si Facebook no entrega correo, la pantalla lo recibe vacío para pedirlo', async () => {
      const { token } = await pendiente('sin-correo', { email: undefined });
      expect((await post('/auth/facebook/pending', { token }).expect(200)).body.email).toBeNull();
    });

    it('con un correo de Facebook que ya tiene cuenta, sin el código no se une ni se entra', async () => {
      const existente = await prisma.user.create({ data: { email: correoDe('victima'), name: 'Víctima', passwordHash: 'hash' } });
      const { perfil, token } = await pendiente('atacante', { email: correoDe('victima') });
      expect(await prisma.authIdentity.count({ where: { userId: existente.id } })).toBe(0);
      // El atacante pide el código: llega al buzón de la víctima, no a él; sin verlo no hay forma de seguir.
      await post('/auth/facebook/code', { token, email: correoDe('victima'), businessName: 'Del atacante' }).expect(200);
      await post('/auth/facebook/confirm', { token, code: '000000' }).expect(400);
      await post('/auth/facebook/confirm', { token, code: '123456' }).expect(400);
      expect(await prisma.authIdentity.count({ where: { userId: existente.id } })).toBe(0);
      expect(await prisma.authIdentity.count({ where: { provider: 'facebook', subject: perfil.id as string } })).toBe(0);
    });

    it('«confirmar» sin haber pedido el código no sirve', async () => {
      const { token } = await pendiente('sin-pedir');
      await post('/auth/facebook/confirm', { token, code: '123456' }).expect(400);
    });
  });

  describe('el código', () => {
    it('llega al correo que escribió la persona, con 6 números, y no queda guardado en claro', async () => {
      const { token } = await pendiente('codigo-ok');
      const email = correoDe('codigo-ok-otro');
      await post('/auth/facebook/code', { token, email, businessName: 'Mi negocio' }).expect(200).then((r) => expect(r.body).toEqual({ ok: true }));
      const code = await ultimoCodigo(email);
      expect(code).toMatch(/^\d{6}$/);
      const guardado = await prisma.pendingFacebookSignup.findFirstOrThrow({ where: { email } });
      expect(guardado.codeHash).not.toContain(code);
      expect(JSON.stringify(guardado)).not.toContain(code);
      expect(buzon.filter({ to: email })[0]!.subject).toContain(code);
    });

    it('responde lo mismo tenga o no cuenta ese correo (no se puede averiguar quién está registrado)', async () => {
      await prisma.user.create({ data: { email: correoDe('ya-esta'), name: 'Ya está', passwordHash: 'hash' } });
      const a = await pendiente('quien-a');
      const b = await pendiente('quien-b');
      const conCuenta = await post('/auth/facebook/code', { token: a.token, email: correoDe('ya-esta'), businessName: 'Negocio' });
      const sinCuenta = await post('/auth/facebook/code', { token: b.token, email: correoDe('no-esta'), businessName: 'Negocio' });
      expect([conCuenta.status, conCuenta.body]).toEqual([sinCuenta.status, sinCuenta.body]);
    });

    it('rechaza un correo mal escrito, un nombre vacío y un enlace inventado', async () => {
      const { token } = await pendiente('datos-malos');
      await post('/auth/facebook/code', { token, email: 'no-es-correo', businessName: 'Negocio' }).expect(400);
      await post('/auth/facebook/code', { token, email: correoDe('x'), businessName: ' ' }).expect(400);
      await post('/auth/facebook/code', { token: 'inventado-inventado-inventado', email: correoDe('x'), businessName: 'Negocio' }).expect(400);
      expect(buzon.filter({ to: correoDe('x') })).toHaveLength(0);
    });

    it('no se pueden pedir más de 3 códigos con el mismo ingreso', async () => {
      const { token } = await pendiente('muchos');
      for (let i = 0; i < 3; i++) await post('/auth/facebook/code', { token, email: correoDe('muchos'), businessName: 'Negocio' }).expect(200);
      await post('/auth/facebook/code', { token, email: correoDe('muchos'), businessName: 'Negocio' }).expect(429);
    });

    it('nadie llena el buzón de otra persona: varios ingresos hacia el mismo correo no pasan del tope', async () => {
      const email = correoDe('buzon-ajeno');
      for (let i = 0; i < 6; i++) {
        const { token } = await pendiente(`bombardeo-${i}`);
        await post('/auth/facebook/code', { token, email, businessName: 'Negocio' }).expect(200);
      }
      await new Promise((r) => setTimeout(r, 500));
      expect(buzon.filter({ to: email }).length).toBeLessThanOrEqual(3);
    });

    it('un código equivocado no crea nada; a los 5 intentos el ingreso se borra y ni el código bueno sirve', async () => {
      const { token } = await pendiente('adivina');
      const email = correoDe('adivina');
      await post('/auth/facebook/code', { token, email, businessName: 'Negocio' }).expect(200);
      const bueno = await ultimoCodigo(email);
      const malo = bueno === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) await post('/auth/facebook/confirm', { token, code: malo }).expect(400);
      await post('/auth/facebook/confirm', { token, code: bueno }).expect(400);
      expect(await prisma.user.count({ where: { email } })).toBe(0);
      // La fila se queda (bloqueada) hasta que venza: borrarla reiniciaría los intentos.
      await post('/auth/facebook/confirm', { token, code: bueno }).expect(400);
    });

    it('con 4 intentos malos el código bueno todavía sirve (el tope es exactamente 5)', async () => {
      const { token } = await pendiente('cuatro-malos');
      const email = correoDe('cuatro-malos');
      await post('/auth/facebook/code', { token, email, businessName: 'Negocio' }).expect(200);
      const bueno = await ultimoCodigo(email);
      const malo = bueno === '000000' ? '111111' : '000000';
      for (let i = 0; i < 4; i++) await post('/auth/facebook/confirm', { token, code: malo }).expect(400);
      await post('/auth/facebook/confirm', { token, code: bueno }).expect(200);
    });

    it('el correo en mayúsculas cuenta como el mismo buzón para el tope de 3 códigos', async () => {
      const email = correoDe('mayus');
      const variantes = [email, email.toUpperCase(), email.replace(marca, marca.toUpperCase()), email, email.toUpperCase()];
      for (let i = 0; i < variantes.length; i++) {
        const { token } = await pendiente(`mayus-${i}`);
        await post('/auth/facebook/code', { token, email: variantes[i]!, businessName: 'Negocio' }).expect(200);
      }
      await new Promise((r) => setTimeout(r, 600));
      expect(buzon.filter({ to: email }).length).toBeLessThanOrEqual(3);
    });

    it('volver a entrar con Facebook no reinicia los topes: el mismo correo no recibe más de 3 códigos ni da más intentos', async () => {
      const email = correoDe('reinicio');
      const perfil = persona('reinicio', { email });
      const codigos: string[] = [];
      for (let vuelta = 0; vuelta < 4; vuelta++) {
        const res = await volver(perfil); // la misma persona de Facebook, una vuelta tras otra
        const token = tokenDe(res);
        await post('/auth/facebook/code', { token, email, businessName: 'Negocio' }).expect(200);
        await new Promise((r) => setTimeout(r, 200));
        if (vuelta < 3) codigos.push(await ultimoCodigo(email));
      }
      await new Promise((r) => setTimeout(r, 500));
      expect(buzon.filter({ to: email })).toHaveLength(3);
      const vivas = await prisma.pendingFacebookSignup.findMany({ where: { email, expiresAt: { gt: new Date() } } });
      expect(vivas.reduce((t, f) => t + f.sends, 0)).toBe(3);
    });

    it('diez peticiones a la vez con el mismo enlace y el mismo correo no pasan de 3 códigos', async () => {
      const { token } = await pendiente('a-la-vez');
      const email = correoDe('a-la-vez');
      await Promise.all(Array.from({ length: 10 }, () => post('/auth/facebook/code', { token, email, businessName: 'Negocio' }, '10.8.8.8').catch(() => undefined)));
      await new Promise((r) => setTimeout(r, 800));
      expect(buzon.filter({ to: email }).length).toBeLessThanOrEqual(3);
      const filas = await prisma.pendingFacebookSignup.findMany({ where: { email } });
      expect(filas.reduce((t, f) => t + f.sends, 0)).toBeLessThanOrEqual(3);
    });

    it('cambiar el correo no borra lo ya mandado al anterior', async () => {
      const { token } = await pendiente('cambia-correo');
      const a = correoDe('cambia-a');
      await post('/auth/facebook/code', { token, email: a, businessName: 'Negocio' }).expect(200);
      await post('/auth/facebook/code', { token, email: correoDe('cambia-b'), businessName: 'Negocio' }).expect(200);
      const delA = await prisma.pendingFacebookSignup.findMany({ where: { email: a } });
      expect(delA.reduce((t, f) => t + f.sends, 0)).toBe(1);
      // Y al correo nuevo solo se le cuenta lo que se le mandó a él.
      const delB = await prisma.pendingFacebookSignup.findMany({ where: { email: correoDe('cambia-b') } });
      expect(delB.reduce((t, f) => t + f.sends, 0)).toBe(1);
    });

    it('un código vencido no sirve', async () => {
      const { token } = await pendiente('vencido');
      const email = correoDe('vencido');
      await post('/auth/facebook/code', { token, email, businessName: 'Negocio' }).expect(200);
      const code = await ultimoCodigo(email);
      await prisma.pendingFacebookSignup.updateMany({ where: { email }, data: { codeExpiresAt: new Date(Date.now() - 1000) } });
      await post('/auth/facebook/confirm', { token, code }).expect(400);
      expect(await prisma.user.count({ where: { email } })).toBe(0);
    });

    it('pedir otro código invalida el anterior', async () => {
      const { token } = await pendiente('reenvio');
      const email = correoDe('reenvio');
      await post('/auth/facebook/code', { token, email, businessName: 'Negocio' }).expect(200);
      const primero = await ultimoCodigo(email);
      await post('/auth/facebook/code', { token, email, businessName: 'Negocio' }).expect(200);
      await vi.waitFor(() => expect(buzon.filter({ to: email })).toHaveLength(2), { timeout: 5000 });
      const segundo = await ultimoCodigo(email);
      // Dos códigos al azar pueden coincidir una vez en un millón: entonces no hay nada que invalidar.
      if (segundo !== primero) await post('/auth/facebook/confirm', { token, code: primero }).expect(400);
      await post('/auth/facebook/confirm', { token, code: segundo }).expect(200);
    });

    it('el código tiene que tener 6 números', async () => {
      const { token } = await pendiente('formato');
      for (const code of ['12345', '1234567', 'abcdef', '', '12 456']) await post('/auth/facebook/confirm', { token, code }).expect(400);
    });
  });

  describe('cuenta nueva', () => {
    it('con el código bueno crea la cuenta, verificada, sin contraseña ni correo de confirmación, con la persona como dueña', async () => {
      const { user, email, perfil, cookie } = await crearCuenta('nueva', 'Panadería Luna');
      expect(user.accounts[0].name).toBe('Panadería Luna');
      expect(cookie.join(';')).toContain('redzy_rt=');
      const u = await prisma.user.findUniqueOrThrow({ where: { email }, include: { memberships: true, identities: true } });
      expect(u.passwordHash).toBeNull();
      expect(u.name).toBe('Persona nueva');
      expect(u.memberships.map((m) => m.role)).toEqual(['OWNER']);
      expect(u.identities).toMatchObject([{ provider: 'facebook', subject: perfil.id, email }]);
      expect(buzon.filter({ to: email }).every((m) => !(m.subject ?? '').toLowerCase().includes('verifica'))).toBe(true);
      expect(await prisma.pendingFacebookSignup.count({ where: { email } })).toBe(0);
    });

    it('el mismo enlace sirve una sola vez, aunque lleguen dos peticiones a la vez', async () => {
      const { token } = await pendiente('una-vez');
      const email = correoDe('una-vez');
      await post('/auth/facebook/code', { token, email, businessName: 'Una vez' }).expect(200);
      const code = await ultimoCodigo(email);
      const [a, b] = await Promise.all([post('/auth/facebook/confirm', { token, code }), post('/auth/facebook/confirm', { token, code })]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 400]);
      await post('/auth/facebook/confirm', { token, code }).expect(400);
      expect(await prisma.membership.count({ where: { user: { email } } })).toBe(1);
    });

    it('un enlace vencido o inventado no sirve', async () => {
      const { token } = await pendiente('enlace-vencido');
      await prisma.pendingFacebookSignup.updateMany({ where: { name: 'Persona enlace-vencido' }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await post('/auth/facebook/pending', { token }).expect(400);
      await post('/auth/facebook/code', { token, email: correoDe('enlace-vencido'), businessName: 'Tarde' }).expect(400);
      await post('/auth/facebook/confirm', { token, code: '123456' }).expect(400);
    });

    it('un registro con correo y contraseña sin verificar de ese correo ya no vale: gana quien demostró el correo', async () => {
      const email = correoDe('pendiente');
      await prisma.pendingSignup.create({ data: { email, businessName: 'Del atacante', passwordHash: 'x', tokenHash: `${marca}-t`, expiresAt: new Date(Date.now() + 3_600_000) } });
      const { user } = await crearCuenta('pendiente', 'Del dueño real');
      expect(user.accounts[0].name).toBe('Del dueño real');
      expect(await prisma.pendingSignup.count({ where: { email } })).toBe(0);
    });

    it('puede escribir otro correo distinto al de Facebook: la cuenta queda con el que demostró', async () => {
      const { email } = await crearCuenta('otro-correo', 'Negocio', correoDe('otro-correo-real'));
      expect(email).toBe(correoDe('otro-correo-real'));
      expect(await prisma.user.count({ where: { email: correoDe('otro-correo') } })).toBe(0);
      expect(await prisma.user.count({ where: { email } })).toBe(1);
    });
  });

  describe('quien ya tiene cuenta', () => {
    it('quien ya entró con Facebook, entra directo (sin escribir nada) a la misma cuenta', async () => {
      const { perfil, user } = await crearCuenta('vuelve');
      const cuentas = await prisma.account.count();
      const res = await volver({ ...perfil, email: undefined });
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/ingreso/facebook`);
      expect(cookieDe(res, 'redzy_rt')).toBeDefined();
      expect(await prisma.account.count()).toBe(cuentas);
      const sesion = await post('/auth/refresh', {}).set('cookie', cookieDe(res, 'redzy_rt')!.split(';')[0]!).expect(200);
      expect(sesion.body.user.accounts[0].id).toBe(user.accounts[0].id);
    });

    it('un correo que ya tiene cuenta (con otras mayúsculas): con el código, entra a esa cuenta y no se crea otra', async () => {
      const email = correoDe('existente');
      const usuario = await prisma.user.create({ data: { email: email.replace(marca, marca.toUpperCase()), name: 'Ya existía', passwordHash: 'hash' } });
      const cuenta = await prisma.account.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
      await prisma.membership.create({ data: { accountId: cuenta.id, userId: usuario.id, role: 'ADVISOR' } });
      const cuentas = await prisma.account.count();
      const { perfil, token } = await pendiente('existente');
      await post('/auth/facebook/code', { token, email, businessName: 'Ignorado' }).expect(200);
      const res = await post('/auth/facebook/confirm', { token, code: await ultimoCodigo(email) }).expect(200);
      expect(res.body.user.id).toBe(usuario.id);
      expect(await prisma.account.count()).toBe(cuentas);
      expect(await prisma.authIdentity.count({ where: { userId: usuario.id, provider: 'facebook', subject: perfil.id as string } })).toBe(1);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: usuario.id } })).passwordHash).toBe('hash');
    });

    it('quien ya tiene cuenta: el código se gasta una sola vez, también con dos peticiones a la vez', async () => {
      const email = correoDe('unir-una-vez');
      const usuario = await prisma.user.create({ data: { email, name: 'Ya existía', passwordHash: 'hash' } });
      const { perfil, token } = await pendiente('unir-una-vez');
      await post('/auth/facebook/code', { token, email, businessName: 'Ignorado' }).expect(200);
      const code = await ultimoCodigo(email);
      const [a, b] = await Promise.all([post('/auth/facebook/confirm', { token, code }), post('/auth/facebook/confirm', { token, code })]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 400]);
      await post('/auth/facebook/confirm', { token, code }).expect(400);
      expect(await prisma.authIdentity.count({ where: { userId: usuario.id, provider: 'facebook', subject: perfil.id as string } })).toBe(1);
    });

    it('entrar con Facebook (con código) reinicia el bloqueo por contraseñas fallidas, igual que Google', async () => {
      const email = correoDe('bloqueado');
      const usuario = await prisma.user.create({ data: { email, name: 'Bloqueado', passwordHash: 'hash', failedLoginAttempts: 7, lockedUntil: new Date(Date.now() + 3_600_000) } });
      const { token } = await pendiente('bloqueado');
      await post('/auth/facebook/code', { token, email, businessName: 'Ignorado' }).expect(200);
      await post('/auth/facebook/confirm', { token, code: await ultimoCodigo(email) }).expect(200);
      const despues = await prisma.user.findUniqueOrThrow({ where: { id: usuario.id } });
      expect(despues.failedLoginAttempts).toBe(0);
      expect(despues.lockedUntil).toBeNull();
    });

    it('si esa cuenta ya está unida a OTRA cuenta de Facebook, no se le da acceso a quien llega ahora', async () => {
      const dueno = await crearCuenta('dueno-fb');
      const { token } = await pendiente('impostor');
      await post('/auth/facebook/code', { token, email: dueno.email, businessName: 'Otro' }).expect(200);
      const code = await ultimoCodigo(dueno.email);
      const res = await post('/auth/facebook/confirm', { token, code }).expect(400);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await prisma.authIdentity.count({ where: { userId: dueno.user.id, provider: 'facebook' } })).toBe(1);
    });
  });

  describe('aislamiento y límites', () => {
    it('una cuenta creada con Facebook no entra a las de otras personas, ni otras a la suya', async () => {
      const a = await crearCuenta('aislada-a');
      const b = await crearCuenta('aislada-b');
      const idA = a.user.accounts[0].id as string;
      const leer = (token: string, cuenta: string) => request(app.getHttpServer()).get('/api/account').set('authorization', `Bearer ${token}`).set('x-account-id', cuenta);
      await leer(a.token, idA).expect(200);
      await leer(b.token, idA).expect(403);
      await leer(a.token, b.user.accounts[0].id).expect(403);
      for (const email of ['gerente@redzilla.co', 'dueno@sonrisa.co']) {
        const ajeno = await post('/auth/login', { email, password: 'Redzy2026!' }).expect(200);
        await leer(ajeno.body.accessToken as string, idA).expect(403);
      }
    });

    it('pedir el código y confirmarlo tienen tope por minuto desde una misma dirección', async () => {
      const fija = '10.251.251.251';
      const falso = { token: 'inventado-inventado-inventado' };
      const codigos: number[] = [];
      const confirmaciones: number[] = [];
      for (let i = 0; i < 25; i++) {
        codigos.push((await post('/auth/facebook/code', { ...falso, email: correoDe('x'), businessName: 'Negocio' }, fija)).status);
        confirmaciones.push((await post('/auth/facebook/confirm', { ...falso, code: '123456' }, '10.252.252.252')).status);
      }
      expect(codigos).toContain(429);
      expect(confirmaciones).toContain(429);
    });

    it('los pasos con enlace tienen tope por minuto desde una misma dirección', async () => {
      const fija = '10.250.250.250';
      const estados: number[] = [];
      for (let i = 0; i < 30; i++) estados.push((await post('/auth/facebook/pending', { token: 'inventado-inventado-inventado' }, fija)).status);
      expect(estados).toContain(429);
    });
  });
});
