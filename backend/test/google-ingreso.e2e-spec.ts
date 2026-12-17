/**
 * A8 · Ingreso con Google. Google se reemplaza por uno falso: no sale ninguna petición a Internet.
 * Contra la base de demostración; los correos se guardan en memoria.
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
import { GoogleOAuthClient } from '../src/modules/google-auth/google-oauth.client.js';
import { GOOGLE_ISSUERS } from '../src/modules/google-auth/google-claims.js';

const marca = `a8-${Date.now().toString(36)}`;
const correoDe = (n: string) => `${marca}-${n}@google-ingreso.test`;
const CLAVE = 'ClaveSegura-2026';

/** El «Google» de la prueba: guarda qué identidad entrega cada código. */
class GoogleFalso {
  configurado = true;
  readonly clientId = 'cliente-de-prueba';
  readonly issuers = GOOGLE_ISSUERS;
  readonly identidades = new Map<string, Record<string, unknown> | null>();
  isConfigured() { return this.configurado; }
  get redirectUri() { return `${env().APP_URL}/api/auth/google/callback`; }
  authorizationUrl(p: { state: string; nonce: string; challenge: string }) {
    return `https://google.test/auth?${new URLSearchParams({ ...p, client_id: this.clientId, redirect_uri: this.redirectUri, scope: 'openid email profile', code_challenge_method: 'S256' })}`;
  }
  async exchange(code: string) { return this.identidades.get(code) ?? null; }
}

describe('Ingreso con Google (A8)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const google = new GoogleFalso();
  const buzon = new InMemoryMailTransport();
  let ip = 0;
  let codigo = 0;

  const desde = () => `10.7.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`;
  const post = (ruta: string, cuerpo: object, ipDe = desde()) => request(app.getHttpServer()).post(`/api${ruta}`).set('x-forwarded-for', ipDe).send(cuerpo);
  const get = (ruta: string, ipDe = desde()) => request(app.getHttpServer()).get(`/api${ruta}`).set('x-forwarded-for', ipDe);
  const cookieDe = (res: request.Response, nombre: string) => ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []).find((c) => c.startsWith(`${nombre}=`));

  /** Empieza en Redzy y devuelve lo que Google recibió, más la cookie de quien empezó. */
  async function empezar(origen = 'login') {
    const res = await get(`/auth/google/start?from=${origen}`).expect(302);
    const url = new URL(res.headers.location!);
    return { url, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, cookie: cookieDe(res, 'redzy_google')!.split(';')[0]! };
  }

  /** Google devuelve a la persona con `identidad`. Por defecto la identidad es válida para esta petición. */
  async function volver(identidad: Record<string, unknown> | null, extra: { state?: string; sinCookie?: boolean; origen?: string; query?: Record<string, string> } = {}) {
    const inicio = await empezar(extra.origen);
    const code = `codigo-${codigo++}`;
    google.identidades.set(
      code,
      identidad && { iss: 'https://accounts.google.com', aud: google.clientId, exp: Date.now() / 1000 + 600, nonce: inicio.nonce, email_verified: true, ...identidad },
    );
    const q = new URLSearchParams({ code, state: extra.state ?? inicio.state, ...extra.query });
    const req = get(`/auth/google/callback?${q}`);
    if (!extra.sinCookie) req.set('cookie', inicio.cookie);
    const res = await req;
    // Se comprueba como las demás peticiones: `.expect(código)` devuelve la respuesta o falla.
    return Object.assign(res, {
      expect: async (estado: number) => {
        expect(res.status).toBe(estado);
        return res;
      },
    });
  }

  const persona = (n: string, extra: Record<string, unknown> = {}) => ({ sub: `sub-${marca}-${n}`, email: correoDe(n), name: `Persona ${n}`, ...extra });
  const tokenDe = (res: request.Response) => new URL(res.headers.location!).hash.slice(1);

  /** Cuenta nueva con Google, de punta a punta: devuelve la sesión. */
  async function crearCuenta(n: string, negocio = `Negocio ${n}`) {
    const vuelta = await volver(persona(n)).then((r) => r.expect(302));
    const res = await post('/auth/google/complete', { token: tokenDe(vuelta), businessName: negocio }).expect(200);
    return { email: correoDe(n), token: res.body.accessToken as string, user: res.body.user, cookie: res.headers['set-cookie'] as unknown as string[] };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport).useValue(buzon)
      .overrideProvider(GoogleOAuthClient).useValue(google)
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
    const usuarios = await prisma.user.findMany({ where: { email: { startsWith: marca } }, select: { id: true, memberships: { select: { accountId: true } } } });
    const cuentas = usuarios.flatMap((u) => u.memberships.map((m) => m.accountId));
    await prisma.invitation.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.aiAgentConfig.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.stage.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.account.deleteMany({ where: { id: { in: cuentas } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { email: { startsWith: marca } } }).catch(() => undefined);
    await prisma.pendingSignup.deleteMany({ where: { email: { startsWith: marca } } });
    await prisma.pendingGoogleSignup.deleteMany({ where: { email: { startsWith: marca } } });
    await app.close();
  });

  describe('la ida', () => {
    it('manda a Google con state, nonce y PKCE, y recuerda lo mismo en una cookie que solo lee el servidor', async () => {
      const res = await get('/auth/google/start?from=registro').expect(302);
      const url = new URL(res.headers.location!);
      expect(url.origin).toBe('https://google.test');
      expect(url.searchParams.get('scope')).toBe('openid email profile');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('redirect_uri')).toBe(`${env().APP_URL}/api/auth/google/callback`);
      const cookie = cookieDe(res, 'redzy_google')!;
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/api/auth/google');
      expect(decodeURIComponent(cookie)).toContain(url.searchParams.get('state')!);
      // Cada ida es distinta.
      expect((await empezar()).state).not.toBe(url.searchParams.get('state'));
    });

    it('«from» solo acepta las pantallas de Redzy: no hay forma de pedir otro destino', async () => {
      await get('/auth/google/start?from=https://evil.example').expect(400);
      await get('/auth/google/start?from=//evil.example').expect(400);
    });

    it('sin el acceso de Google configurado, vuelve al ingreso con un aviso claro', async () => {
      google.configurado = false;
      try {
        const res = await get('/auth/google/start?from=login').expect(302);
        expect(res.headers.location).toBe(`${env().APP_URL}/login?google=no-disponible`);
        expect(cookieDe(res, 'redzy_google')).toBeUndefined();
      } finally {
        google.configurado = true;
      }
    });
  });

  describe('la vuelta', () => {
    it('sin la cookie de quien empezó no entra nadie ni se crea nada', async () => {
      const antes = await prisma.pendingGoogleSignup.count();
      const res = await (await volver(persona('sin-cookie'), { sinCookie: true })).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
      expect(cookieDe(res, 'redzy_rt')).toBeUndefined();
      expect(await prisma.pendingGoogleSignup.count()).toBe(antes);
    });

    it('con un «state» que no es el suyo no entra: así nadie le mete a otra persona su propia sesión', async () => {
      const res = await (await volver(persona('otro-state'), { state: 'a'.repeat(43) })).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
      expect(await prisma.user.count({ where: { email: correoDe('otro-state') } })).toBe(0);
    });

    it('una identidad con el nonce de otra petición no sirve (no se puede repetir una vieja)', async () => {
      const res = await (await volver(persona('nonce-viejo', { nonce: 'de-otra-peticion' }))).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
    });

    it('si Google no acepta el código, o no entrega identidad, avisa y no entra', async () => {
      const res = await (await volver(null)).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
    });

    it('si la persona niega el permiso en Google, vuelve a la pantalla de donde salió con un mensaje claro', async () => {
      const inicio = await empezar('registro');
      const res = await get(`/auth/google/callback?error=access_denied&state=${inicio.state}`).set('cookie', inicio.cookie).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/registro?google=denegado`);
    });

    it('la cookie de la ida se borra al volver: la misma vuelta no se puede repetir', async () => {
      const inicio = await empezar();
      const res = await get(`/auth/google/callback?error=access_denied&state=${inicio.state}`).set('cookie', inicio.cookie).expect(302);
      expect(cookieDe(res, 'redzy_google')).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('un correo que Google no da por verificado no entra, no se une a una cuenta y no deja nada guardado', async () => {
      const { email } = await crearCuenta('verificado-real');
      const antes = await prisma.authIdentity.count();
      const res = await (await volver({ sub: `sub-${marca}-impostor`, email, name: 'Impostor', email_verified: false })).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=correo-sin-verificar`);
      expect(cookieDe(res, 'redzy_rt')).toBeUndefined();
      expect(await prisma.authIdentity.count()).toBe(antes);
      const nueva = correoDe('sin-verificar-google');
      await (await volver({ sub: `sub-${marca}-sv`, email: nueva, email_verified: false })).expect(302);
      expect(await prisma.pendingGoogleSignup.count({ where: { email: nueva } })).toBe(0);
    });

    it('la vuelta siempre termina en una pantalla de Redzy, venga lo que venga en la dirección', async () => {
      const pantallas = [
        await (await volver(persona('destino-1'), { query: { redirect: 'https://evil.example', next: 'https://evil.example', from: 'https://evil.example' } })).expect(302),
        await (await volver(null, { query: { redirect_uri: 'https://evil.example', returnTo: '//evil.example' } })).expect(302),
      ];
      // Solo estas pantallas, con el aviso o la ruta fija: ningún valor de la petición llega a la dirección.
      for (const r of pantallas) expect(r.headers.location).toMatch(new RegExp(`^${env().APP_URL.replace(/[.*+?^${}()|[\]\\/]/g, '\\      for (const r of pantallas) expect(r.headers.location!.startsWith(`${env().APP_URL}/`)).toBe(true);')}/(ingreso/google|login\\?google=[a-z-]+|registro/google#[A-Za-z0-9_-]+|registro\\?google=[a-z-]+)/**
 * A8 · Ingreso con Google. Google se reemplaza por uno falso: no sale ninguna petición a Internet.
 * Contra la base de demostración; los correos se guardan en memoria.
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
import { GoogleOAuthClient } from '../src/modules/google-auth/google-oauth.client.js';
import { GOOGLE_ISSUERS } from '../src/modules/google-auth/google-claims.js';

const marca = `a8-${Date.now().toString(36)}`;
const correoDe = (n: string) => `${marca}-${n}@google-ingreso.test`;
const CLAVE = 'ClaveSegura-2026';

/** El «Google» de la prueba: guarda qué identidad entrega cada código. */
class GoogleFalso {
  configurado = true;
  readonly clientId = 'cliente-de-prueba';
  readonly issuers = GOOGLE_ISSUERS;
  readonly identidades = new Map<string, Record<string, unknown> | null>();
  isConfigured() { return this.configurado; }
  get redirectUri() { return `${env().APP_URL}/api/auth/google/callback`; }
  authorizationUrl(p: { state: string; nonce: string; challenge: string }) {
    return `https://google.test/auth?${new URLSearchParams({ ...p, client_id: this.clientId, redirect_uri: this.redirectUri, scope: 'openid email profile', code_challenge_method: 'S256' })}`;
  }
  async exchange(code: string) { return this.identidades.get(code) ?? null; }
}

describe('Ingreso con Google (A8)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const google = new GoogleFalso();
  const buzon = new InMemoryMailTransport();
  let ip = 0;
  let codigo = 0;

  const desde = () => `10.7.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`;
  const post = (ruta: string, cuerpo: object, ipDe = desde()) => request(app.getHttpServer()).post(`/api${ruta}`).set('x-forwarded-for', ipDe).send(cuerpo);
  const get = (ruta: string, ipDe = desde()) => request(app.getHttpServer()).get(`/api${ruta}`).set('x-forwarded-for', ipDe);
  const cookieDe = (res: request.Response, nombre: string) => ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []).find((c) => c.startsWith(`${nombre}=`));

  /** Empieza en Redzy y devuelve lo que Google recibió, más la cookie de quien empezó. */
  async function empezar(origen = 'login') {
    const res = await get(`/auth/google/start?from=${origen}`).expect(302);
    const url = new URL(res.headers.location!);
    return { url, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, cookie: cookieDe(res, 'redzy_google')!.split(';')[0]! };
  }

  /** Google devuelve a la persona con `identidad`. Por defecto la identidad es válida para esta petición. */
  async function volver(identidad: Record<string, unknown> | null, extra: { state?: string; sinCookie?: boolean; origen?: string; query?: Record<string, string> } = {}) {
    const inicio = await empezar(extra.origen);
    const code = `codigo-${codigo++}`;
    google.identidades.set(
      code,
      identidad && { iss: 'https://accounts.google.com', aud: google.clientId, exp: Date.now() / 1000 + 600, nonce: inicio.nonce, email_verified: true, ...identidad },
    );
    const q = new URLSearchParams({ code, state: extra.state ?? inicio.state, ...extra.query });
    const req = get(`/auth/google/callback?${q}`);
    if (!extra.sinCookie) req.set('cookie', inicio.cookie);
    const res = await req;
    // Se comprueba como las demás peticiones: `.expect(código)` devuelve la respuesta o falla.
    return Object.assign(res, {
      expect: async (estado: number) => {
        expect(res.status).toBe(estado);
        return res;
      },
    });
  }

  const persona = (n: string, extra: Record<string, unknown> = {}) => ({ sub: `sub-${marca}-${n}`, email: correoDe(n), name: `Persona ${n}`, ...extra });
  const tokenDe = (res: request.Response) => new URL(res.headers.location!).hash.slice(1);

  /** Cuenta nueva con Google, de punta a punta: devuelve la sesión. */
  async function crearCuenta(n: string, negocio = `Negocio ${n}`) {
    const vuelta = await volver(persona(n)).then((r) => r.expect(302));
    const res = await post('/auth/google/complete', { token: tokenDe(vuelta), businessName: negocio }).expect(200);
    return { email: correoDe(n), token: res.body.accessToken as string, user: res.body.user, cookie: res.headers['set-cookie'] as unknown as string[] };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport).useValue(buzon)
      .overrideProvider(GoogleOAuthClient).useValue(google)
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
    const usuarios = await prisma.user.findMany({ where: { email: { startsWith: marca } }, select: { id: true, memberships: { select: { accountId: true } } } });
    const cuentas = usuarios.flatMap((u) => u.memberships.map((m) => m.accountId));
    await prisma.invitation.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.aiAgentConfig.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.stage.deleteMany({ where: { accountId: { in: cuentas } } });
    await prisma.account.deleteMany({ where: { id: { in: cuentas } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { email: { startsWith: marca } } }).catch(() => undefined);
    await prisma.pendingSignup.deleteMany({ where: { email: { startsWith: marca } } });
    await prisma.pendingGoogleSignup.deleteMany({ where: { email: { startsWith: marca } } });
    await app.close();
  });

  describe('la ida', () => {
    it('manda a Google con state, nonce y PKCE, y recuerda lo mismo en una cookie que solo lee el servidor', async () => {
      const res = await get('/auth/google/start?from=registro').expect(302);
      const url = new URL(res.headers.location!);
      expect(url.origin).toBe('https://google.test');
      expect(url.searchParams.get('scope')).toBe('openid email profile');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('redirect_uri')).toBe(`${env().APP_URL}/api/auth/google/callback`);
      const cookie = cookieDe(res, 'redzy_google')!;
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/api/auth/google');
      expect(decodeURIComponent(cookie)).toContain(url.searchParams.get('state')!);
      // Cada ida es distinta.
      expect((await empezar()).state).not.toBe(url.searchParams.get('state'));
    });

    it('«from» solo acepta las pantallas de Redzy: no hay forma de pedir otro destino', async () => {
      await get('/auth/google/start?from=https://evil.example').expect(400);
      await get('/auth/google/start?from=//evil.example').expect(400);
    });

    it('sin el acceso de Google configurado, vuelve al ingreso con un aviso claro', async () => {
      google.configurado = false;
      try {
        const res = await get('/auth/google/start?from=login').expect(302);
        expect(res.headers.location).toBe(`${env().APP_URL}/login?google=no-disponible`);
        expect(cookieDe(res, 'redzy_google')).toBeUndefined();
      } finally {
        google.configurado = true;
      }
    });
  });

  describe('la vuelta', () => {
    it('sin la cookie de quien empezó no entra nadie ni se crea nada', async () => {
      const antes = await prisma.pendingGoogleSignup.count();
      const res = await (await volver(persona('sin-cookie'), { sinCookie: true })).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
      expect(cookieDe(res, 'redzy_rt')).toBeUndefined();
      expect(await prisma.pendingGoogleSignup.count()).toBe(antes);
    });

    it('con un «state» que no es el suyo no entra: así nadie le mete a otra persona su propia sesión', async () => {
      const res = await (await volver(persona('otro-state'), { state: 'a'.repeat(43) })).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
      expect(await prisma.user.count({ where: { email: correoDe('otro-state') } })).toBe(0);
    });

    it('una identidad con el nonce de otra petición no sirve (no se puede repetir una vieja)', async () => {
      const res = await (await volver(persona('nonce-viejo', { nonce: 'de-otra-peticion' }))).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
    });

    it('si Google no acepta el código, o no entrega identidad, avisa y no entra', async () => {
      const res = await (await volver(null)).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=intenta-de-nuevo`);
    });

    it('si la persona niega el permiso en Google, vuelve a la pantalla de donde salió con un mensaje claro', async () => {
      const inicio = await empezar('registro');
      const res = await get(`/auth/google/callback?error=access_denied&state=${inicio.state}`).set('cookie', inicio.cookie).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/registro?google=denegado`);
    });

    it('la cookie de la ida se borra al volver: la misma vuelta no se puede repetir', async () => {
      const inicio = await empezar();
      const res = await get(`/auth/google/callback?error=access_denied&state=${inicio.state}`).set('cookie', inicio.cookie).expect(302);
      expect(cookieDe(res, 'redzy_google')).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('un correo que Google no da por verificado no entra, no se une a una cuenta y no deja nada guardado', async () => {
      const { email } = await crearCuenta('verificado-real');
      const antes = await prisma.authIdentity.count();
      const res = await (await volver({ sub: `sub-${marca}-impostor`, email, name: 'Impostor', email_verified: false })).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=correo-sin-verificar`);
      expect(cookieDe(res, 'redzy_rt')).toBeUndefined();
      expect(await prisma.authIdentity.count()).toBe(antes);
      const nueva = correoDe('sin-verificar-google');
      await (await volver({ sub: `sub-${marca}-sv`, email: nueva, email_verified: false })).expect(302);
      expect(await prisma.pendingGoogleSignup.count({ where: { email: nueva } })).toBe(0);
    });

    it('la vuelta siempre termina en una pantalla de Redzy, venga lo que venga en la dirección', async () => {
      const pantallas = [
        await (await volver(persona('destino-1'), { query: { redirect: 'https://evil.example', next: 'https://evil.example', from: 'https://evil.example' } })).expect(302),
        await (await volver(null, { query: { redirect_uri: 'https://evil.example', returnTo: '//evil.example' } })).expect(302),
      ];
));
    });
  });

  describe('persona nueva', () => {
    it('pide el nombre del negocio antes de crear nada y lo trae rellenado con el nombre de la persona', async () => {
      const vuelta = await (await volver(persona('nueva', { name: 'Ana Pérez' }))).expect(302);
      expect(vuelta.headers.location).toMatch(new RegExp(`^${env().APP_URL}/registro/google#[A-Za-z0-9_-]{20,}$`));
      // Todavía no hay usuario, ni cuenta, ni sesión.
      expect(await prisma.user.count({ where: { email: correoDe('nueva') } })).toBe(0);
      expect(cookieDe(vuelta, 'redzy_rt')).toBeUndefined();
      const token = tokenDe(vuelta);
      const pendiente = await post('/auth/google/pending', { token }).expect(200);
      expect(pendiente.body).toEqual({ name: 'Ana Pérez', email: correoDe('nueva') });
      // El enlace no se guarda tal cual.
      const guardado = await prisma.pendingGoogleSignup.findFirstOrThrow({ where: { email: correoDe('nueva') } });
      expect(guardado.tokenHash).not.toContain(token);
    });

    it('al escribir el nombre se crea la cuenta: verificada sin correo, en prueba, con la persona como dueña y sin contraseña', async () => {
      const { email, user, cookie, token } = await crearCuenta('dueno', 'Tienda La Ñapa');
      expect(user.email).toBe(email);
      expect(user.name).toBe('Persona dueno');
      expect(user.accounts).toHaveLength(1);
      expect(user.accounts[0]).toMatchObject({ name: 'Tienda La Ñapa', role: 'OWNER', plan: 'Demo' });
      expect(user).toMatchObject({ tienePassword: false, conGoogle: true });
      expect(JSON.stringify(user)).not.toContain('passwordHash');
      expect(cookie.some((c) => c.startsWith('redzy_rt=') && c.includes('Path=/api/auth'))).toBe(true);
      const registro = await prisma.user.findUniqueOrThrow({ where: { email }, include: { identities: true } });
      expect(registro.passwordHash).toBeNull();
      expect(registro.identities).toMatchObject([{ provider: 'google', subject: `sub-${marca}-dueno` }]);
      // Ningún correo de confirmación.
      await new Promise((r) => setTimeout(r, 200));
      expect(buzon.filter({ to: email })).toHaveLength(0);
      const yo = await request(app.getHttpServer()).get('/api/auth/me').set('authorization', `Bearer ${token}`).expect(200);
      expect(yo.body.email).toBe(email);
    });

    it('sin contraseña no se entra por la puerta de la contraseña', async () => {
      const { email } = await crearCuenta('sin-clave');
      await post('/auth/login', { email, password: CLAVE }).expect(401);
      await post('/auth/login', { email, password: '' }).expect(400);
    });

    it('el nombre del negocio es obligatorio y se valida', async () => {
      const token = tokenDe(await (await volver(persona('sin-nombre'))).expect(302));
      await post('/auth/google/complete', { token, businessName: ' ' }).expect(400);
      await post('/auth/google/complete', { token, businessName: 'x'.repeat(81) }).expect(400);
      await post('/auth/google/complete', { token }).expect(400);
      // Con el nombre bien escrito, el mismo enlace todavía sirve: lo malo no lo gasta.
      await post('/auth/google/complete', { token, businessName: 'Mi negocio' }).expect(200);
    });

    it('el enlace sirve una sola vez, aunque lleguen dos peticiones a la vez', async () => {
      const token = tokenDe(await (await volver(persona('una-vez'))).expect(302));
      const crear = () => post('/auth/google/complete', { token, businessName: 'Una vez' });
      const [a, b] = await Promise.all([crear(), crear()]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 400]);
      await crear().expect(400);
      expect(await prisma.membership.count({ where: { user: { email: correoDe('una-vez') } } })).toBe(1);
    });

    it('un enlace vencido o inventado no sirve', async () => {
      const token = tokenDe(await (await volver(persona('vencido'))).expect(302));
      await prisma.pendingGoogleSignup.updateMany({ where: { email: correoDe('vencido') }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await post('/auth/google/pending', { token }).expect(400);
      await post('/auth/google/complete', { token, businessName: 'Tarde' }).expect(400);
      await post('/auth/google/complete', { token: 'inventado-inventado-inventado', businessName: 'Falso' }).expect(400);
      expect(await prisma.user.count({ where: { email: correoDe('vencido') } })).toBe(0);
    });

    it('si antes había un registro con correo y contraseña sin verificar, ese correo ya no vale: gana quien lo demostró con Google', async () => {
      const email = correoDe('pendiente');
      await prisma.pendingSignup.create({ data: { email, businessName: 'Del atacante', passwordHash: 'x', tokenHash: `${marca}-t`, expiresAt: new Date(Date.now() + 3_600_000) } });
      const { user } = await crearCuenta('pendiente', 'Del dueño real');
      expect(user.accounts[0].name).toBe('Del dueño real');
      expect(await prisma.pendingSignup.count({ where: { email } })).toBe(0);
    });
  });

  describe('persona que ya tiene cuenta', () => {
    it('entra a la cuenta que ya existe con ese correo, sin importar mayúsculas, y no crea otra', async () => {
      const email = correoDe('existente');
      const usuario = await prisma.user.create({ data: { email: email.replace(marca, marca.toUpperCase()), name: 'Ya existía', passwordHash: 'hash' } });
      const cuenta = await prisma.account.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
      await prisma.membership.create({ data: { accountId: cuenta.id, userId: usuario.id, role: 'ADVISOR' } });
      const res = await (await volver(persona('existente', { email: email.toUpperCase() }))).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/ingreso/google`);
      const rt = cookieDe(res, 'redzy_rt')!;
      expect(rt).toContain('HttpOnly');
      expect(rt).toContain('Path=/api/auth');
      const sesion = await post('/auth/refresh', {}).set('cookie', rt.split(';')[0]!).expect(200);
      expect(sesion.body.user.id).toBe(usuario.id);
      expect(sesion.body.user.accounts.map((a: { id: string }) => a.id)).toEqual([cuenta.id]);
      expect(await prisma.user.count({ where: { email: { equals: email, mode: 'insensitive' } } })).toBe(1);
      expect(await prisma.pendingGoogleSignup.count({ where: { email } })).toBe(0);
      expect(await prisma.authIdentity.count({ where: { userId: usuario.id } })).toBe(1);
      // Su contraseña de siempre sigue sirviendo: Google no se la quita.
      expect((await prisma.user.findUniqueOrThrow({ where: { id: usuario.id } })).passwordHash).toBe('hash');
    });

    it('la segunda vez entra por su identificador de Google, aunque haya cambiado de correo en Google', async () => {
      const { user } = await crearCuenta('cambia-correo');
      const res = await (await volver(persona('cambia-correo', { email: correoDe('cambia-correo-nuevo') }))).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/ingreso/google`);
      const sesion = await post('/auth/refresh', {}).set('cookie', cookieDe(res, 'redzy_rt')!.split(';')[0]!).expect(200);
      expect(sesion.body.user.id).toBe(user.id);
      expect(await prisma.user.count({ where: { email: correoDe('cambia-correo-nuevo') } })).toBe(0);
    });

    it('si ese correo ya está unido a OTRA cuenta de Google, no se le da acceso a quien llega ahora', async () => {
      const { email } = await crearCuenta('ya-unido');
      const res = await (await volver({ sub: `sub-${marca}-otra-persona`, email })).expect(302);
      expect(res.headers.location).toBe(`${env().APP_URL}/login?google=otra-cuenta`);
      expect(cookieDe(res, 'redzy_rt')).toBeUndefined();
      expect(await prisma.authIdentity.count({ where: { subject: `sub-${marca}-otra-persona` } })).toBe(0);
    });

    it('si entra una persona con Google justo cuando ya se creó la cuenta, no se crea una segunda', async () => {
      const token = tokenDe(await (await volver(persona('carrera'))).expect(302));
      // Otra vuelta de la misma persona termina antes y crea la cuenta.
      const otro = tokenDe(await (await volver(persona('carrera'))).expect(302));
      await post('/auth/google/complete', { token: otro, businessName: 'Primera' }).expect(200);
      await post('/auth/google/complete', { token, businessName: 'Segunda' }).expect(400);
      expect(await prisma.membership.count({ where: { user: { email: correoDe('carrera') } } })).toBe(1);
    });

    it('con un enlace válido, si mientras tanto ya existe un usuario con ese correo, no se crea otra cuenta y se le dice con claridad', async () => {
      const token = tokenDe(await (await volver(persona('ya-existe'))).expect(302));
      await prisma.user.create({ data: { email: correoDe('ya-existe'), name: 'Ya existía', passwordHash: null } });
      const res = await post('/auth/google/complete', { token, businessName: 'Otra' }).expect(400);
      expect(res.body.message).toContain('Ya tienes una cuenta');
      expect(await prisma.membership.count({ where: { user: { email: correoDe('ya-existe') } } })).toBe(0);
    });
  });

  describe('ponerse una contraseña después', () => {
    it('quien entró con Google recibe un enlace por correo, se pone una contraseña y entra con las dos formas', async () => {
      const { email, cookie } = await crearCuenta('con-clave');
      await post('/auth/password/forgot', { email }).expect(202);
      await vi.waitFor(() => expect(buzon.filter({ to: email }).length).toBeGreaterThanOrEqual(1), { timeout: 5000 });
      const token = /\/clave\/nueva#([A-Za-z0-9_-]{20,})/.exec(buzon.filter({ to: email })[0]!.html ?? '')![1]!;
      const res = await post('/auth/password/reset', { token, password: 'ClaveNueva-2027' }).expect(200);
      expect(res.body.user).toMatchObject({ tienePassword: true, conGoogle: true });
      await post('/auth/login', { email, password: 'ClaveNueva-2027' }).expect(200);
      // Y Google sigue entrando.
      const g = await (await volver(persona('con-clave'))).expect(302);
      expect(g.headers.location).toBe(`${env().APP_URL}/ingreso/google`);
      // La sesión anterior a poner la contraseña ya no se renueva.
      await post('/auth/refresh', {}).set('cookie', cookie).expect(401);
    });
  });

  describe('invitaciones a quien entra solo con Google', () => {
    it('no puede unirse a otro equipo sin contraseña, no se acerca al bloqueo y se le dice cómo seguir', async () => {
      const dueno = await crearCuenta('invita-equipo');
      const invitada = await crearCuenta('invitada-google');
      const antes = buzon.filter({ to: invitada.email }).length;
      await request(app.getHttpServer())
        .post('/api/members/invite')
        .set('authorization', `Bearer ${dueno.token}`)
        .set('x-account-id', dueno.user.accounts[0].id as string)
        .send({ email: invitada.email, role: 'ADVISOR' })
        .expect(201);
      await vi.waitFor(() => expect(buzon.filter({ to: invitada.email }).length).toBeGreaterThan(antes), { timeout: 5000 });
      const token = /\/invitacion\/([A-Za-z0-9_-]+)/.exec(buzon.filter({ to: invitada.email }).at(-1)!.text ?? '')![1]!;
      for (let i = 0; i < 6; i++) {
        const res = await post('/auth/invitations/accept', { token, name: 'Invitada', password: 'cualquier-clave-123' }).expect(401);
        expect(res.body.message).toContain('Google');
      }
      const usuario = await prisma.user.findFirstOrThrow({ where: { email: invitada.email } });
      expect(usuario.failedLoginAttempts).toBe(0);
      expect(usuario.lockedUntil).toBeNull();
      expect(await prisma.membership.count({ where: { userId: usuario.id } })).toBe(1);
    });
  });

  describe('aislamiento y límites', () => {
    it('una cuenta creada con Google no entra a las de otras personas, ni otras a la suya', async () => {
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

    it('sin sesión, los datos de una persona no se pueden leer con el enlace de otra', async () => {
      const tokenA = tokenDe(await (await volver(persona('espiada'))).expect(302));
      // El enlace entrega solo nombre y correo de quien lo tiene, y ningún dato de una cuenta.
      const res = await post('/auth/google/pending', { token: tokenA }).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['email', 'name']);
    });

    it('frena muchos intentos seguidos desde la misma IP', async () => {
      const estados: number[] = [];
      for (let i = 0; i < 24; i++) estados.push((await post('/auth/google/complete', { token: 'x'.repeat(30), businessName: 'Mucho' }, '10.9.7.7')).status);
      expect(estados).toContain(429);
      const inicios: number[] = [];
      for (let i = 0; i < 24; i++) inicios.push((await get('/auth/google/start', '10.9.7.8')).status);
      expect(inicios).toContain(429);
    });
  });
});
