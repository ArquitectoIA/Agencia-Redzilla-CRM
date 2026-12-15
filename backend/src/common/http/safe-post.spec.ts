import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postJsonSafely } from './safe-post.js';

describe('postJsonSafely: nunca sale a redes internas', () => {
  it.each(['http://127.0.0.1/hook', 'http://10.0.0.5/hook', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/hook', 'http://192.168.1.10:8080/x'])(
    'bloquea %s sin conectar',
    async (url) => {
      const result = await postJsonSafely(url, '{}', {});
      expect(result.ok).toBe(false);
      expect(result.blocked).toBe(true);
      expect(result.statusCode).toBeNull();
      expect(result.error).toMatch(/dirección/i);
    },
  );

  it('rechaza lo que no es http(s) o trae usuario y contraseña', async () => {
    for (const url of ['ftp://x.co/a', 'file:///etc/passwd', 'https://user:pass@x.co/a', 'no es un enlace']) {
      const result = await postJsonSafely(url, '{}', {});
      expect(result.ok, url).toBe(false);
      expect(result.statusCode, url).toBeNull();
    }
  });

  it('un nombre que resuelve a una IP interna también se bloquea', async () => {
    const result = await postJsonSafely('http://localhost/hook', '{}', {});
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
  });
});

describe('postJsonSafely: entrega a un destino permitido', () => {
  let server: http.Server;
  let url: string;
  const seen: { method?: string; headers: http.IncomingHttpHeaders; body: string }[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen.push({ method: req.method, headers: req.headers, body });
        if (req.url === '/redirige') {
          res.writeHead(302, { location: 'http://127.0.0.1/interno' }).end();
        } else if (req.url === '/error') {
          res.writeHead(500).end('boom');
        } else {
          res.writeHead(200).end('ok');
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  // El destino de la prueba es local; el permiso viene de la opción explícita de prueba, no de una variable de entorno.
  const local = { allowPrivateForTests: true };

  it('envía el cuerpo y las cabeceras tal cual y devuelve el código', async () => {
    const result = await postJsonSafely(`${url}/ok`, '{"a":1}', { 'x-redzy-event': 'contact.created' }, local);
    expect(result).toMatchObject({ ok: true, statusCode: 200, blocked: false, error: null });
    expect(seen.at(-1)?.method).toBe('POST');
    expect(seen.at(-1)?.body).toBe('{"a":1}');
    expect(seen.at(-1)?.headers['x-redzy-event']).toBe('contact.created');
    expect(seen.at(-1)?.headers['content-type']).toBe('application/json');
  });

  it('un código de error no es éxito y se informa', async () => {
    const result = await postJsonSafely(`${url}/error`, '{}', {}, local);
    expect(result).toMatchObject({ ok: false, statusCode: 500 });
    expect(result.error).toContain('500');
  });

  it('no sigue redirecciones (no sirve para llegar a una red interna por la puerta de atrás)', async () => {
    const result = await postJsonSafely(`${url}/redirige`, '{}', {}, local);
    expect(result.ok).toBe(false);
    expect(result.statusCode).toBe(302);
    expect(seen.filter((s) => s.body === '{}').length).toBeGreaterThan(0);
  });

  it('un destino que no responde a tiempo se informa como fallo', async () => {
    const slow = http.createServer(() => undefined);
    await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve));
    try {
      const port = (slow.address() as AddressInfo).port;
      const result = await postJsonSafely(`http://127.0.0.1:${port}/`, '{}', {}, { ...local, timeoutMs: 200 });
      expect(result.ok).toBe(false);
      expect(result.statusCode).toBeNull();
      expect(result.error).toMatch(/tiempo/i);
    } finally {
      slow.closeAllConnections();
      await new Promise<void>((resolve) => slow.close(() => resolve()));
    }
  });
});
