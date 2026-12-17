import { conectarConMeta, MetaConexionError, pinDelNumero } from './whatsapp-embedded.js';

/** B1 · El servidor cambia el código del asistente de Meta por el token y deja el número funcionando de verdad. */
describe('conectarConMeta', () => {
  const ajustes = { appId: '999', appSecret: 'SECRETO-DE-LA-APP', version: 'v23.0' };
  const TOKEN = 'TOKEN-DEL-CLIENTE';

  type Llamada = { url: string; metodo: string; cuerpo: string; auth: string | null };

  /** Un Meta de mentira: responde según el camino y apunta cada llamada. */
  function metaDeMentira(opciones: { enCoexistencia?: boolean; sinCampoCoexistencia?: boolean; sinNumeroVisible?: boolean; telefonos?: string[]; falla?: Record<string, unknown> } = {}) {
    const llamadas: Llamada[] = [];
    const telefonos = opciones.telefonos ?? ['111'];
    const fetchFn = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const metodo = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      llamadas.push({ url, metodo, cuerpo: typeof init?.body === 'string' ? init.body : '', auth: headers.get('authorization') });
      const responde = (cuerpo: unknown, ok = true) => new Response(JSON.stringify(cuerpo), { status: ok ? 200 : 400 });
      for (const [fragmento, error] of Object.entries(opciones.falla ?? {})) {
        if (url.includes(fragmento)) return responde({ error }, false);
      }
      if (url.includes('/oauth/access_token')) return responde({ access_token: TOKEN, token_type: 'bearer' });
      if (url.includes('/phone_numbers')) return responde({ data: telefonos.map((id) => ({ id })) });
      if (url.includes('/register')) return responde({ success: true });
      if (url.includes('/subscribed_apps')) return responde({ success: true });
      return responde({
        ...(opciones.sinNumeroVisible ? {} : { display_phone_number: '+57 300 123 4567' }),
        verified_name: 'Mi Negocio',
        ...(opciones.sinCampoCoexistencia ? {} : { is_on_biz_app: Boolean(opciones.enCoexistencia) }),
      });
    });
    return { fetchFn: fetchFn as unknown as typeof fetch, llamadas };
  }

  it('cambia el código por el token sin poner el secreto en la dirección', async () => {
    const { fetchFn, llamadas } = metaDeMentira();
    await conectarConMeta({ code: 'CODIGO-UNICO', wabaId: '555' }, ajustes, fetchFn);
    const canje = llamadas.find((l) => l.url.includes('/oauth/access_token'))!;
    expect(canje.metodo).toBe('POST');
    expect(canje.url).not.toContain('SECRETO-DE-LA-APP');
    expect(canje.url).not.toContain('CODIGO-UNICO');
    expect(canje.cuerpo).toContain('client_secret=SECRETO-DE-LA-APP');
    expect(canje.cuerpo).toContain('code=CODIGO-UNICO');
  });

  it('número normal: registra el número y suscribe la app a la cuenta de WhatsApp', async () => {
    const { fetchFn, llamadas } = metaDeMentira();
    const r = await conectarConMeta({ code: 'c', wabaId: '555', phoneNumberId: '111' }, ajustes, fetchFn);
    const registro = llamadas.find((l) => l.url.includes('/111/register'))!;
    expect(registro.auth).toBe(`Bearer ${TOKEN}`);
    expect(registro.cuerpo).toContain('messaging_product');
    expect(registro.cuerpo).toMatch(/"pin":"\d{6}"/);
    expect(llamadas.some((l) => l.url.includes('/555/subscribed_apps') && l.metodo === 'POST' && l.auth === `Bearer ${TOKEN}`)).toBe(true);
    expect(r).toMatchObject({ accessToken: TOKEN, wabaId: '555', phoneNumberId: '111', numero: '573001234567', nombre: 'Mi Negocio', coexistencia: false });
    expect(r.pin).toMatch(/^\d{6}$/);
  });

  it('coexistencia: no registra el número (ya lo está) pero sí suscribe la app', async () => {
    const { fetchFn, llamadas } = metaDeMentira({ enCoexistencia: true });
    const r = await conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn);
    expect(llamadas.some((l) => l.url.includes('/register'))).toBe(false);
    expect(llamadas.some((l) => l.url.includes('/555/subscribed_apps'))).toBe(true);
    expect(r.coexistencia).toBe(true);
    expect(r.pin).toBeUndefined();
  });

  it('en coexistencia el asistente solo da la cuenta: el número se saca de Meta', async () => {
    const { fetchFn } = metaDeMentira({ enCoexistencia: true, telefonos: ['777'] });
    const r = await conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn);
    expect(r.phoneNumberId).toBe('777');
  });

  it('un número que no es de esa cuenta de WhatsApp se rechaza y no se registra nada', async () => {
    const { fetchFn, llamadas } = metaDeMentira({ telefonos: ['111'] });
    await expect(conectarConMeta({ code: 'c', wabaId: '555', phoneNumberId: '222' }, ajustes, fetchFn)).rejects.toMatchObject({ codigo: 'NUMERO' });
    expect(llamadas.some((l) => l.url.includes('/register') || l.url.includes('/subscribed_apps'))).toBe(false);
  });

  it('con varios números y sin saber cuál, pide elegir en vez de adivinar', async () => {
    const { fetchFn } = metaDeMentira({ telefonos: ['1', '2'] });
    await expect(conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn)).rejects.toMatchObject({ codigo: 'VARIOS' });
  });

  it('un código vencido da un mensaje claro y nunca deja ver el secreto ni el token', async () => {
    const { fetchFn } = metaDeMentira({ falla: { '/oauth/access_token': { message: `Code expired ${ajustes.appSecret}`, code: 100 } } });
    const error = await conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MetaConexionError);
    expect((error as MetaConexionError).codigo).toBe('CODIGO');
    expect((error as Error).message).not.toContain(ajustes.appSecret);
    expect((error as Error).message).not.toContain(TOKEN);
  });

  it('si Meta no puede activar el número, no se da por conectado y se muestra el motivo', async () => {
    const { fetchFn } = metaDeMentira({ falla: { '/register': { message: 'x', code: 133005, error_user_msg: 'El número tiene verificación en dos pasos.' } } });
    await expect(conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn)).rejects.toMatchObject({ codigo: 'ACTIVAR', message: expect.stringContaining('dos pasos') });
  });

  it('si no se puede suscribir la app a la cuenta, falla: «Conectado» sin mensajes no vale', async () => {
    const { fetchFn } = metaDeMentira({ falla: { '/subscribed_apps': { message: 'sin permiso', code: 200 } } });
    await expect(conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn)).rejects.toMatchObject({ codigo: 'SUSCRIBIR' });
  });

  it('la coexistencia la decide Meta y no el navegador: sin marca del navegador pero con is_on_biz_app, no se registra', async () => {
    const { fetchFn, llamadas } = metaDeMentira({ enCoexistencia: true });
    const r = await conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn);
    expect(llamadas.some((l) => l.url.includes('/register'))).toBe(false);
    expect(r).toMatchObject({ coexistencia: true });
    expect(r.pin).toBeUndefined();
  });

  it('si Meta no dice que está en la app del teléfono, se registra aunque alguien mande coexistencia desde el navegador', async () => {
    for (const opciones of [{ enCoexistencia: false }, { sinCampoCoexistencia: true }]) {
      const { fetchFn, llamadas } = metaDeMentira(opciones);
      const r = await conectarConMeta({ code: 'c', wabaId: '555', coexistencia: true } as never, ajustes, fetchFn);
      expect(llamadas.some((l) => l.url.includes('/register'))).toBe(true);
      expect(r.coexistencia).toBe(false);
    }
  });

  it('todas las llamadas con el token (menos el canje) llevan Authorization y ninguna lleva el token en la dirección', async () => {
    const { fetchFn, llamadas } = metaDeMentira();
    await conectarConMeta({ code: 'c', wabaId: '555', phoneNumberId: '111' }, ajustes, fetchFn);
    const conToken = llamadas.filter((l) => !l.url.includes('/oauth/access_token'));
    expect(conToken.length).toBe(4);
    for (const l of conToken) {
      expect(l.auth, l.url).toBe(`Bearer ${TOKEN}`);
      expect(l.url).not.toContain(TOKEN);
    }
  });

  it('un mensaje de Meta que repite el token no lo deja salir', async () => {
    const { fetchFn } = metaDeMentira({ falla: { '/register': { message: `falló con ${TOKEN} y ${ajustes.appSecret}`, code: 1 } } });
    const error = (await conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn).catch((e: unknown) => e)) as MetaConexionError;
    expect(error.codigo).toBe('ACTIVAR');
    expect(error.message).not.toContain(TOKEN);
    expect(error.message).not.toContain(ajustes.appSecret);
  });

  it('registra primero y suscribe después, siempre con el mismo PIN para el mismo número (un reintento no choca con el PIN ya puesto)', async () => {
    const uno = metaDeMentira();
    const a = await conectarConMeta({ code: 'c', wabaId: '555', phoneNumberId: '111' }, ajustes, uno.fetchFn);
    const orden = uno.llamadas.map((l) => (l.url.includes('/register') ? 'register' : l.url.includes('/subscribed_apps') ? 'suscribir' : ''));
    expect(orden.indexOf('register')).toBeGreaterThan(-1);
    expect(orden.indexOf('register')).toBeLessThan(orden.indexOf('suscribir'));
    const dos = metaDeMentira();
    const b = await conectarConMeta({ code: 'otro', wabaId: '555', phoneNumberId: '111' }, ajustes, dos.fetchFn);
    expect(b.pin).toBe(a.pin);
    expect(a.pin).toBe(pinDelNumero('111', ajustes.appSecret));
    expect(pinDelNumero('112', ajustes.appSecret)).not.toBe(pinDelNumero('111', ajustes.appSecret));
    expect(pinDelNumero('111', 'otro-secreto-de-app')).not.toBe(pinDelNumero('111', ajustes.appSecret));
  });

  it('al reconectar reutiliza el PIN guardado y no inventa otro', async () => {
    const { fetchFn, llamadas } = metaDeMentira();
    const r = await conectarConMeta({ code: 'c', wabaId: '555', phoneNumberId: '111', pin: '654321' }, ajustes, fetchFn);
    expect(r.pin).toBe('654321');
    expect(llamadas.find((l) => l.url.includes('/register'))!.cuerpo).toContain('"pin":"654321"');
  });

  it('un número sin número visible no se da por conectado', async () => {
    const { fetchFn, llamadas } = metaDeMentira({ sinNumeroVisible: true });
    await expect(conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn)).rejects.toMatchObject({ codigo: 'NUMERO' });
    expect(llamadas.some((l) => l.url.includes('/register') || l.url.includes('/subscribed_apps'))).toBe(false);
  });

  it('pide hasta 100 números por página para no perder el elegido', async () => {
    const { fetchFn, llamadas } = metaDeMentira();
    await conectarConMeta({ code: 'c', wabaId: '555' }, ajustes, fetchFn);
    expect(llamadas.find((l) => l.url.includes('/phone_numbers'))!.url).toContain('limit=100');
  });
});
