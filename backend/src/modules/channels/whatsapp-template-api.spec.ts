import { Logger } from '@nestjs/common';
import { WhatsAppCloudAdapter } from './adapters/whatsapp-cloud.adapter.js';

const crypto = { encrypt: (p: string) => `enc:${p}`, decrypt: (s: string) => s.slice(4) };
const channel = (creds: object = { accessToken: 'TOKEN-SECRETO', wabaId: '2333' }) =>
  ({ id: 'ch1', accountId: 'acc', type: 'WHATSAPP', name: 'Ventas', externalId: 'PN1', settings: {}, credentials: crypto.encrypt(JSON.stringify(creds)) }) as never;
const reply = (status: number, data: unknown) => Promise.resolve(new Response(JSON.stringify(data), { status }));
const file = { data: Uint8Array.from([0xff, 0xd8, 0xff, 1, 2]), mimeType: 'image/jpeg', fileName: 'promo.jpg' };

beforeAll(() => {
  // Configuración mínima de prueba: ningún valor es real.
  vi.stubEnv('DATABASE_URL', 'postgresql://x:x@localhost:5433/x');
  vi.stubEnv('JWT_ACCESS_SECRET', 'a'.repeat(32));
  vi.stubEnv('JWT_REFRESH_SECRET', 'b'.repeat(32));
  vi.stubEnv('ENCRYPTION_KEY', Buffer.alloc(32, 1).toString('base64'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => vi.unstubAllEnvs());

const adapter = new WhatsAppCloudAdapter(crypto as never);
const calls = (fetch: ReturnType<typeof vi.fn>) => fetch.mock.calls.map(([url, init]) => ({ url: new URL(url as string), init: init as RequestInit & { headers: Record<string, string> } }));

describe('crear una plantilla en Meta', () => {
  const definition = { name: 'promo_navidad', language: 'es_CO', category: 'MARKETING', components: [{ type: 'BODY', text: 'Hola' }] };

  it('manda nombre, idioma, categoría y partes a la cuenta de mensajes, con el token solo en la cabecera', async () => {
    const fetch = vi.fn().mockImplementation(() => reply(200, { id: 987, status: 'pending', category: 'MARKETING' }));
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.createTemplate(channel(), definition)).resolves.toEqual({ id: '987', status: 'PENDING', category: 'MARKETING' });
    const [{ url, init }] = calls(fetch);
    expect(url.host).toBe('graph.facebook.com');
    expect(url.pathname).toMatch(/\/2333\/message_templates$/);
    expect(url.search).toBe('');
    expect(init.method).toBe('POST');
    expect(init.headers.authorization).toBe('Bearer TOKEN-SECRETO');
    expect(JSON.parse(init.body as string)).toEqual({ name: 'promo_navidad', language: 'es_CO', category: 'MARKETING', parameter_format: 'POSITIONAL', components: definition.components });
  });

  it('el rechazo de Meta sale completo, sin el token, también en el registro', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => reply(400, { error: { code: 100, error_subcode: 2388024, message: 'Invalid parameter', error_user_title: 'Ya existe', error_user_msg: 'Hay contenido en este idioma TOKEN-SECRETO' } })));
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const failure = (await adapter.createTemplate(channel(), definition).catch((e: Error) => e)) as Error;
    expect(failure.message).toBe('Meta no creó la plantilla: Invalid parameter · Ya existe · Hay contenido en este idioma *** (código 100/2388024)');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('TOKEN-SECRETO');
  });

  it.each([
    [190, 'token de acceso'],
    [200, 'no tiene permiso'],
  ])('explica el código %i', async (code, reason) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => reply(403, { error: { code, message: 'x' } })));
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(adapter.createTemplate(channel(), definition)).rejects.toThrow(reason);
  });

  it('si Meta no responde, el error no arrastra nada de la petición', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('socket TOKEN-SECRETO')));
    const failure = (await adapter.createTemplate(channel(), definition).catch((e: Error) => e)) as Error;
    expect(failure.message).toBe('Meta no respondió. Inténtalo de nuevo en unos minutos.');
  });

  it('sin el ID de la cuenta de mensajes no llama a Meta', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.createTemplate(channel({ accessToken: 'T' }), definition)).rejects.toThrow('cuenta de mensajes');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('una respuesta sin identificador no cuenta como creada', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => reply(200, { status: 'PENDING' })));
    await expect(adapter.createTemplate(channel(), definition)).rejects.toThrow('identificador');
  });
});

describe('editar y borrar', () => {
  it('editar manda las partes completas al identificador de la plantilla', async () => {
    const fetch = vi.fn().mockImplementation(() => reply(200, { success: true }));
    vi.stubGlobal('fetch', fetch);
    await adapter.editTemplate(channel(), '987', { components: [{ type: 'BODY', text: 'Nuevo' }], category: 'UTILITY' });
    const [{ url, init }] = calls(fetch);
    expect(url.pathname).toMatch(/\/987$/);
    expect(JSON.parse(init.body as string)).toEqual({ components: [{ type: 'BODY', text: 'Nuevo' }], category: 'UTILITY' });
  });

  it('editar sin categoría no la manda', async () => {
    const fetch = vi.fn().mockImplementation(() => reply(200, { success: true }));
    vi.stubGlobal('fetch', fetch);
    await adapter.editTemplate(channel(), '987', { components: [] });
    expect(JSON.parse(calls(fetch)[0]!.init.body as string)).toEqual({ components: [] });
  });

  it('el límite de ediciones de Meta se muestra tal cual', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => reply(400, { error: { code: 100, error_subcode: 2388085, message: 'Edit limit', error_user_msg: 'Ya la editaste hoy' } })));
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(adapter.editTemplate(channel(), '987', { components: [] })).rejects.toThrow('Meta no aceptó los cambios: Edit limit · Ya la editaste hoy (código 100/2388085)');
  });

  it('un identificador que no es número no llega a la dirección', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.editTemplate(channel(), '../me', { components: [] })).rejects.toThrow('no es válido');
    await expect(adapter.deleteTemplate(channel(), '1/2', 'x')).rejects.toThrow('no es válido');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('borrar pide solo esa plantilla: identificador y nombre', async () => {
    const fetch = vi.fn().mockImplementation(() => reply(200, { success: true }));
    vi.stubGlobal('fetch', fetch);
    await adapter.deleteTemplate(channel(), '987', 'promo_navidad');
    const [{ url, init }] = calls(fetch);
    expect(init.method).toBe('DELETE');
    expect(url.pathname).toMatch(/\/2333\/message_templates$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({ hsm_id: '987', name: 'promo_navidad' });
  });

  it('si Meta falla al borrar, se sabe por qué', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => reply(400, { error: { code: 100, message: 'No se puede borrar' } })));
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(adapter.deleteTemplate(channel(), '987', 'x')).rejects.toThrow('Meta no borró la plantilla: No se puede borrar (código 100)');
  });
});

describe('motivo del rechazo', () => {
  it('lo pide por identificador y nunca falla', async () => {
    const fetch = vi.fn().mockImplementationOnce(() => reply(200, { rejected_reason: 'invalid_format', id: '987' })).mockImplementationOnce(() => reply(200, { rejected_reason: 'NONE' })).mockImplementationOnce(() => reply(400, { error: { code: 100, message: 'x' } }));
    vi.stubGlobal('fetch', fetch);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(adapter.templateRejection(channel(), '987')).resolves.toBe('INVALID_FORMAT');
    await expect(adapter.templateRejection(channel(), '987')).resolves.toBeUndefined();
    await expect(adapter.templateRejection(channel(), '987')).resolves.toBeUndefined();
    expect(calls(fetch)[0]!.url.searchParams.get('fields')).toBe('rejected_reason');
  });
});

describe('archivos', () => {
  it('la muestra se sube en dos pasos a nombre de la app del token', async () => {
    const fetch = vi
      .fn()
      .mockImplementationOnce(() => reply(200, { id: '1157' }))
      .mockImplementationOnce(() => reply(200, { id: 'upload:MTphdHRh?sig=ARZ_q-1' }))
      .mockImplementationOnce(() => reply(200, { h: '4::aW1hZ2U=:ARa' }));
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.uploadTemplateSample(channel(), file)).resolves.toBe('4::aW1hZ2U=:ARa');
    const [app, session, upload] = calls(fetch);
    expect(app!.url.pathname).toMatch(/\/app$/);
    expect(session!.url.pathname).toMatch(/\/1157\/uploads$/);
    expect(Object.fromEntries(session!.url.searchParams)).toEqual({ file_name: 'promo.jpg', file_length: '5', file_type: 'image/jpeg' });
    expect(session!.init.headers.authorization).toBe('OAuth TOKEN-SECRETO');
    expect(upload!.url.host).toBe('graph.facebook.com');
    expect(upload!.url.pathname).toMatch(/\/upload:MTphdHRh$/);
    expect(upload!.url.searchParams.get('sig')).toBe('ARZ_q-1');
    expect(upload!.init.headers).toMatchObject({ authorization: 'OAuth TOKEN-SECRETO', file_offset: '0' });
    expect(upload!.init.body).toBe(file.data);
    for (const c of calls(fetch)) expect(c.url.toString()).not.toContain('TOKEN-SECRETO');
  });

  it('una sesión de carga con otra forma no se sigue', async () => {
    const fetch = vi.fn().mockImplementationOnce(() => reply(200, { id: '1157' })).mockImplementationOnce(() => reply(200, { id: 'upload:../../otro/camino' }));
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.uploadTemplateSample(channel(), file)).rejects.toThrow('sesión de carga válida');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('si Meta rechaza la carga, se muestra su motivo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => reply(200, { id: '1157' })).mockImplementationOnce(() => reply(403, { error: { code: 3, message: 'Application does not have the capability' } })));
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(adapter.uploadTemplateSample(channel(), file)).rejects.toThrow('Meta no recibió el archivo de muestra: Application does not have the capability (código 3)');
  });

  it('el archivo para enviar se entrega por el número y devuelve su id', async () => {
    const fetch = vi.fn().mockImplementation(() => reply(200, { id: 'MEDIA-1' }));
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.uploadMedia(channel(), file)).resolves.toBe('MEDIA-1');
    const [{ url, init }] = calls(fetch);
    expect(url.pathname).toMatch(/\/PN1\/media$/);
    const form = init.body as FormData;
    expect(form.get('messaging_product')).toBe('whatsapp');
    expect(form.get('type')).toBe('image/jpeg');
    expect((form.get('file') as File).name).toBe('promo.jpg');
    expect((form.get('file') as File).size).toBe(5);
  });
});
