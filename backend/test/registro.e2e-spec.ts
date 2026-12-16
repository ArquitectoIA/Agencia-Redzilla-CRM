/**
 * A1 · Registro público: crear la cuenta, verificar el correo y recuperar la contraseña, sin ayuda del equipo.
 * Contra la base de demostración; los correos se guardan en memoria (no sale ninguno).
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

const CLAVE = 'ClaveSegura-2026';
const marca = `a1-${Date.now().toString(36)}`;
const correoDe = (nombre: string) => `${marca}-${nombre}@registro.test`;

describe('Registro público y recuperación de contraseña (A1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const buzon = new InMemoryMailTransport();
  let ip = 0;

  /** Cada llamada sale de una IP distinta: el límite por IP se prueba aparte. */
  const post = (ruta: string, cuerpo: object, desde = `10.1.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`) =>
    request(app.getHttpServer()).post(`/api${ruta}`).set('x-forwarded-for', desde).send(cuerpo);
  const login = (email: string, password: string) => post('/auth/login', { email, password });
  const registrar = (email: string, extra: object = {}) => post('/auth/register', { businessName: 'Tienda La Ñapa', email, password: CLAVE, ...extra });
  const correosA = (email: string) => buzon.filter({ to: email });
  /** El correo sale sin hacer esperar la respuesta: se espera a que llegue. */
  const esperarCorreos = async (email: string, cuantos: number) => {
    await vi.waitFor(() => expect(correosA(email).length).toBeGreaterThanOrEqual(cuantos), { timeout: 5000 });
    return correosA(email);
  };
  const llave = (correo: { text?: string; html?: string }, ruta: string) => {
    const hallada = new RegExp(`${ruta}#([A-Za-z0-9_-]{20,})`).exec(correo.html ?? '');
    if (!hallada) throw new Error(`El correo no trae enlace a ${ruta}`);
    return hallada[1]!;
  };
  /** Registro y verificación completos: devuelve la sesión. */
  async function crearCuenta(nombre: string) {
    const email = correoDe(nombre);
    await registrar(email).expect(202);
    const [correo] = await esperarCorreos(email, 1);
    const res = await post('/auth/register/verify', { token: llave(correo!, '/registro/verificar'), password: CLAVE }).expect(200);
    return { email, token: res.body.accessToken as string, user: res.body.user, cookie: res.headers['set-cookie'] as unknown as string[] };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailTransport).useValue(buzon).compile();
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
    await app.close();
  });

  it('registrarse envía el correo y todavía no deja entrar ni crea nada', async () => {
    const email = correoDe('sin-verificar');
    await registrar(email.toUpperCase()).expect(202);
    const [correo] = await esperarCorreos(email, 1);
    expect(correo!.html).toContain('/registro/verificar#');
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    await login(email, CLAVE).expect(401);
    const pendiente = await prisma.pendingSignup.findFirstOrThrow({ where: { email } });
    expect(pendiente.passwordHash).not.toContain(CLAVE);
    expect(correo!.html).not.toContain(pendiente.tokenHash);
    // Nada escrito por quien pide viaja a una dirección sin verificar.
    expect(correo!.html).not.toContain('Ñapa');
  });

  it('rechaza datos incompletos y contraseñas cortas', async () => {
    await registrar('no-es-correo').expect(400);
    await registrar(correoDe('corta'), { password: '123' }).expect(400);
    await registrar(correoDe('sin-nombre'), { businessName: ' ' }).expect(400);
    await post('/auth/register/verify', { token: 'x' }).expect(400);
  });

  it('al verificar se crea la cuenta con su dueño, en la agencia del registro y con sus valores por defecto', async () => {
    const { email, user } = await crearCuenta('dueno');
    expect(user.email).toBe(email);
    expect(user.accounts).toHaveLength(1);
    expect(user.accounts[0]).toMatchObject({ name: 'Tienda La Ñapa', role: 'OWNER', plan: 'Demo' });
    const cuenta = await prisma.account.findUniqueOrThrow({ where: { id: user.accounts[0].id }, include: { agency: true, pipelines: true } });
    expect(cuenta.agency.slug).toBe('registro-publico');
    expect(cuenta.slug).toMatch(/^tienda-la-napa-[a-f0-9]{6}$/);
    const diasDeDemo = (cuenta.planVenceEl!.getTime() - Date.now()) / 86_400_000;
    expect(diasDeDemo).toBeGreaterThan(4.9);
    expect(diasDeDemo).toBeLessThanOrEqual(5);
    expect(cuenta.pipelines.length).toBeGreaterThan(0);
    expect(await prisma.pendingSignup.count({ where: { email } })).toBe(0);
    await login(email, CLAVE).expect(200);
  });

  it('el enlace de verificación sirve una sola vez, aunque lleguen dos peticiones a la vez', async () => {
    const email = correoDe('una-vez');
    await registrar(email).expect(202);
    const [correo] = await esperarCorreos(email, 1);
    const token = llave(correo!, '/registro/verificar');
    const verificar = () => post('/auth/register/verify', { token, password: CLAVE });
    const [a, b] = await Promise.all([verificar(), verificar()]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 400]);
    await verificar().expect(400);
    expect(await prisma.membership.count({ where: { user: { email } } })).toBe(1);
  });

  it('un enlace de verificación vencido no sirve', async () => {
    const email = correoDe('vencido');
    await registrar(email).expect(202);
    const [correo] = await esperarCorreos(email, 1);
    await prisma.pendingSignup.updateMany({ where: { email }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await post('/auth/register/verify', { token: llave(correo!, '/registro/verificar'), password: CLAVE }).expect(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it('con un correo ya registrado responde igual, avisa por correo y no crea ni cambia nada', async () => {
    const { email } = await crearCuenta('repetido');
    const antes = correosA(email).length;
    const res = await registrar(email, { password: 'OtraClave-99999', businessName: 'Otro negocio' }).expect(202);
    expect(res.body).toEqual({ ok: true });
    const correos = await esperarCorreos(email, antes + 1);
    expect(correos.at(-1)!.html).toContain('/clave/nueva#');
    expect(correos.at(-1)!.html).not.toContain('/registro/verificar#');
    await login(email, 'OtraClave-99999').expect(401);
    await login(email, CLAVE).expect(200);
    expect(await prisma.membership.count({ where: { user: { email } } })).toBe(1);
  });

  it('no manda más de 3 correos a la misma dirección en 15 minutos', async () => {
    const email = correoDe('insistente');
    for (let i = 0; i < 5; i++) await registrar(email).expect(202);
    await esperarCorreos(email, 3);
    await new Promise((r) => setTimeout(r, 300));
    expect(correosA(email)).toHaveLength(3);
  });

  it('frena muchos intentos seguidos desde la misma IP', async () => {
    const estados: number[] = [];
    for (let i = 0; i < 22; i++) estados.push((await post('/auth/password/forgot', { email: correoDe('nadie') }, '10.9.9.9')).status);
    expect(estados).toContain(429);
  });

  it('pedir recuperar una cuenta que no existe responde igual y no manda correo', async () => {
    const res = await post('/auth/password/forgot', { email: correoDe('fantasma') }).expect(202);
    expect(res.body).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 300));
    expect(correosA(correoDe('fantasma'))).toHaveLength(0);
  });

  it('recupera la contraseña: entra con la nueva, la vieja y las sesiones anteriores dejan de servir', async () => {
    const { email, cookie } = await crearCuenta('olvido');
    const antes = correosA(email).length;
    await post('/auth/password/forgot', { email: ` ${email.toUpperCase()} ` }).expect(202);
    const correo = (await esperarCorreos(email, antes + 1)).at(-1)!;
    const token = llave(correo, '/clave/nueva');
    await post('/auth/password/reset', { token, password: 'corta' }).expect(400);
    const res = await post('/auth/password/reset', { token, password: 'ClaveNueva-2027' }).expect(200);
    expect(res.body.accessToken).toBeTruthy();
    await login(email, CLAVE).expect(401);
    await login(email, 'ClaveNueva-2027').expect(200);
    // La sesión vieja no se renueva, y presentarla no tumba la sesión nueva (la de `res`).
    await post('/auth/refresh', {}).set('cookie', cookie).expect(401);
    await post('/auth/refresh', {}).set('cookie', res.headers['set-cookie'] as unknown as string[]).expect(200);
    await post('/auth/password/reset', { token, password: 'OtraClave-2028' }).expect(400);
  });

  it('un enlace de contraseña vencido no sirve', async () => {
    const { email } = await crearCuenta('tarde');
    const antes = correosA(email).length;
    await post('/auth/password/forgot', { email }).expect(202);
    const token = llave((await esperarCorreos(email, antes + 1)).at(-1)!, '/clave/nueva');
    await prisma.passwordReset.updateMany({ where: { user: { email } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await post('/auth/password/reset', { token, password: 'ClaveNueva-2027' }).expect(400);
    await login(email, CLAVE).expect(200);
  });

  it('otra cuenta y la agencia Redzilla no entran a la cuenta nueva', async () => {
    const nueva = await crearCuenta('aislada');
    const otra = await crearCuenta('vecina');
    const accountId = nueva.user.accounts[0].id as string;
    const leer = (token: string) => request(app.getHttpServer()).get('/api/account').set('authorization', `Bearer ${token}`).set('x-account-id', accountId);
    await leer(nueva.token).expect(200);
    await leer(otra.token).expect(403);
    for (const email of ['gerente@redzilla.co', 'dueno@sonrisa.co']) {
      const ajeno = await login(email, 'Redzy2026!').expect(200);
      await leer(ajeno.body.accessToken as string).expect(403);
    }
  });

  /** Pide recuperar y devuelve la llave del correo que acaba de llegar. */
  async function pedirClave(email: string) {
    const antes = correosA(email).length;
    await post('/auth/password/forgot', { email }).expect(202);
    return llave((await esperarCorreos(email, antes + 1)).at(-1)!, '/clave/nueva');
  }

  it('los enlaces vencen a las 24 horas (verificación) y a la hora (contraseña)', async () => {
    const pendiente = correoDe('plazo');
    await registrar(pendiente).expect(202);
    const registro = await prisma.pendingSignup.findFirstOrThrow({ where: { email: pendiente } });
    expect(Math.round((registro.expiresAt.getTime() - registro.createdAt.getTime()) / 3_600_000)).toBe(24);
    const { email } = await crearCuenta('plazo-clave');
    await pedirClave(email);
    const reset = await prisma.passwordReset.findFirstOrThrow({ where: { user: { email } } });
    expect(Math.round((reset.expiresAt.getTime() - reset.createdAt.getTime()) / 60_000)).toBe(60);
  });

  it('tampoco al recuperar se mandan más de 3 correos a la misma persona', async () => {
    const { email } = await crearCuenta('tope-clave');
    const antes = correosA(email).length;
    for (let i = 0; i < 5; i++) await post('/auth/password/forgot', { email }).expect(202);
    await registrar(email).expect(202);
    await esperarCorreos(email, antes + 3);
    await new Promise((r) => setTimeout(r, 300));
    expect(correosA(email)).toHaveLength(antes + 3);
  });

  it('al cambiar la clave mueren los demás enlaces, y el mismo enlace dos veces a la vez solo gana una', async () => {
    const { email } = await crearCuenta('dos-enlaces');
    const viejo = await pedirClave(email);
    const nuevo = await pedirClave(email);
    const cambiar = (token: string) => post('/auth/password/reset', { token, password: 'ClaveNueva-2027' });
    const [a, b] = await Promise.all([cambiar(nuevo), cambiar(nuevo)]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 400]);
    await cambiar(viejo).expect(400);
  });

  it('cambiar la clave quita el bloqueo por intentos fallidos', async () => {
    const { email } = await crearCuenta('bloqueado');
    for (let i = 0; i < 5; i++) await login(email, 'no-es-la-clave').expect(401);
    await login(email, CLAVE).expect(401);
    await post('/auth/password/reset', { token: await pedirClave(email), password: 'ClaveNueva-2027' }).expect(200);
    await login(email, 'ClaveNueva-2027').expect(200);
  });

  it('un usuario antiguo guardado con mayúsculas puede recuperar y no se duplica', async () => {
    const { email } = await crearCuenta('mayusculas');
    const guardado = email.replace('a1-', 'A1-');
    await prisma.user.update({ where: { email }, data: { email: guardado } });
    try {
      const antes = buzon.mails.length;
      await post('/auth/password/forgot', { email }).expect(202);
      await registrar(email).expect(202);
      await vi.waitFor(() => expect(buzon.mails.length).toBe(antes + 2));
      expect(await prisma.pendingSignup.count({ where: { email } })).toBe(0);
    } finally {
      await prisma.user.update({ where: { email: guardado }, data: { email } });
    }
  });

  it('en producción sin credenciales de correo, registro y recuperación dicen que no están disponibles', async () => {
    const original = env().NODE_ENV;
    env().NODE_ENV = 'production';
    try {
      await registrar(correoDe('sin-smtp')).expect(503);
      await post('/auth/password/forgot', { email: correoDe('sin-smtp') }).expect(503);
    } finally {
      env().NODE_ENV = original;
    }
  });

  it.each(['/auth/register', '/auth/register/verify', '/auth/password/reset'])('%s también se frena por IP', async (ruta) => {
    const desde = `10.8.${ruta.length}.1`;
    const estados: number[] = [];
    for (let i = 0; i < 22; i++) estados.push((await post(ruta, {}, desde)).status);
    expect(estados).toContain(429);
  });

  it('con la contraseña de otra persona el enlace no crea la cuenta', async () => {
    const email = correoDe('suplantado');
    await registrar(email, { password: 'Clave-del-atacante-1' }).expect(202);
    const [correo] = await esperarCorreos(email, 1);
    const token = llave(correo!, '/registro/verificar');
    await post('/auth/register/verify', { token, password: CLAVE }).expect(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  async function invitar(cuenta: Awaited<ReturnType<typeof crearCuenta>>, email: string) {
    return request(app.getHttpServer())
      .post('/api/members/invite')
      .set('authorization', `Bearer ${cuenta.token}`)
      .set('x-account-id', cuenta.user.accounts[0].id as string)
      .send({ email, role: 'ADVISOR' });
  }
  const llaveDeInvitacion = (texto: string) => texto.match(/\/invitacion\/([A-Za-z0-9_-]+)/)![1]!;

  it('en una cuenta registrada sola, la invitación llega solo al correo invitado', async () => {
    const dueno = await crearCuenta('invita-nuevo');
    const email = correoDe('invitado');
    const res = await invitar(dueno, email);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ inviteUrl: null, sentTo: email });
    const [correo] = await esperarCorreos(email, 1);
    expect(correo!.html).not.toContain('Tienda La Ñapa');
    await post('/auth/invitations/accept', { token: llaveDeInvitacion(correo!.text!), name: 'Invitado', password: CLAVE }).expect(200);
  });

  it('invitar un correo que ya tiene usuario no sirve para entrar como esa persona', async () => {
    const atacante = await crearCuenta('invita');
    const victima = await crearCuenta('victima');
    const antes = correosA(victima.email).length;
    expect((await invitar(atacante, victima.email)).body.inviteUrl).toBeNull();
    const correo = (await esperarCorreos(victima.email, antes + 1)).at(-1)!;
    const token = llaveDeInvitacion(correo.text!);
    const aceptar = (password: string) => post('/auth/invitations/accept', { token, name: 'Intruso', password });
    await aceptar('una-clave-cualquiera').expect(401);
    expect(await prisma.membership.count({ where: { user: { email: victima.email } } })).toBe(1);
    // Con su propia contraseña, la persona sí puede unirse.
    await aceptar(CLAVE).expect(200);
    expect(await prisma.membership.count({ where: { user: { email: victima.email } } })).toBe(2);
  });

  it('tampoco por invitaciones se le llena el buzón a una persona', async () => {
    const dueno = await crearCuenta('invita-mucho');
    const email = correoDe('acosado');
    const estados: number[] = [];
    for (let i = 0; i < 4; i++) estados.push((await invitar(dueno, email)).status);
    expect(estados).toEqual([201, 201, 201, 429]);
  });

  it('el guion bajo de un correo no coincide con otro correo parecido', async () => {
    await crearCuenta('ana-x-perez');
    const parecido = correoDe('ana_x_perez').replace('ana_x_perez', 'ana_x-perez');
    await registrar(parecido).expect(202);
    const [correo] = await esperarCorreos(parecido, 1);
    expect(correo!.html).toContain('/registro/verificar#');
  });

  it('peticiones simultáneas no se saltan el tope de correos', async () => {
    const email = correoDe('rafaga');
    await Promise.all(Array.from({ length: 8 }, () => registrar(email).expect(202)));
    expect(await prisma.pendingSignup.count({ where: { email } })).toBe(3);
  });
});
