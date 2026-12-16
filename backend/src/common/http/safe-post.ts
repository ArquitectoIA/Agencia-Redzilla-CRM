import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { isPrivateAddress } from '../../modules/contacts/source-url.js';

export interface SafePostResult {
  /** El destino respondió con un código 2xx. */
  ok: boolean;
  /** Código HTTP de la respuesta; vacío si no se llegó a conectar. */
  statusCode: number | null;
  /** Mensaje en español, listo para mostrar. Vacío si salió bien. */
  error: string | null;
  /** Se negó a conectar porque la dirección es interna o no permitida. */
  blocked: boolean;
  durationMs: number;
}

export interface SafePostOptions {
  timeoutMs?: number;
  /** Solo para pruebas automáticas contra un servidor local. En producción nunca se pasa. */
  allowPrivateForTests?: boolean;
}

const BLOCKED_MESSAGE = 'Esa dirección apunta a una red interna o no permitida';
const DEFAULT_TIMEOUT_MS = 10_000;

class BlockedAddressError extends Error {}

/** `lookup` de red que se niega a conectar con direcciones privadas. Se mira justo al conectar: cambiar el DNS después no sirve. */
const safeLookup = ((hostname: string, options: dns.LookupOptions, callback: (...args: unknown[]) => void) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((a) => isPrivateAddress(a.address))) return callback(new BlockedAddressError(BLOCKED_MESSAGE));
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}) as unknown as net.LookupFunction;

const fail = (started: number, error: string, extra: Partial<SafePostResult> = {}): SafePostResult => ({
  ok: false,
  statusCode: null,
  error,
  blocked: false,
  durationMs: Date.now() - started,
  ...extra,
});

/**
 * Envía un POST con JSON a una dirección elegida por el cliente (un webhook). Nunca conecta con redes internas ni con el propio
 * servidor, no sigue redirecciones y no devuelve lo que el destino responda: solo el código. No lanza errores: siempre devuelve el resultado.
 */
export async function postJsonSafely(rawUrl: string, body: string, headers: Record<string, string>, options: SafePostOptions = {}): Promise<SafePostResult> {
  const started = Date.now();
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return fail(started, 'La dirección no es válida');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return fail(started, 'La dirección debe empezar por https://');
  if (url.username || url.password) return fail(started, 'La dirección no puede llevar usuario ni contraseña');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const allowPrivate = options.allowPrivateForTests === true;
  // Una IP escrita a mano no pasa por el DNS: se revisa aquí.
  if (!allowPrivate && net.isIP(host) && isPrivateAddress(host)) return fail(started, BLOCKED_MESSAGE, { blocked: true });

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return new Promise<SafePostResult>((resolve) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(
      url,
      {
        method: 'POST',
        ...(allowPrivate ? {} : { lookup: safeLookup }),
        timeout: timeoutMs,
        headers: { ...headers, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body).toString(), 'user-agent': 'RedzyWebhooks/1.0' },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        res.resume(); // se descarta lo que responda
        res.on('end', () => {
          const ok = statusCode >= 200 && statusCode < 300;
          resolve({ ok, statusCode, error: ok ? null : `El destino respondió con el código ${statusCode}`, blocked: false, durationMs: Date.now() - started });
        });
        res.on('error', () => resolve(fail(started, 'Se cortó la conexión', { statusCode })));
      },
    );
    req.on('timeout', () => {
      resolve(fail(started, 'El destino no respondió a tiempo'));
      req.destroy();
    });
    req.on('error', (err) => {
      if (err instanceof BlockedAddressError) return resolve(fail(started, BLOCKED_MESSAGE, { blocked: true }));
      resolve(fail(started, 'No se pudo conectar con esa dirección'));
    });
    req.end(body);
  });
}

/**
 * Revisa una dirección antes de guardarla: que sea http(s), sin usuario ni contraseña, y que no apunte a una red interna
 * (ni escrita como IP ni por lo que resuelve su nombre). Devuelve el motivo en español, o null si sirve.
 * Al enviar se vuelve a revisar al conectar (`postJsonSafely`), así que cambiar el DNS después tampoco sirve.
 */
export async function checkPublicUrl(rawUrl: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'La dirección no es válida. Cópiala completa, empezando por https://';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'La dirección debe empezar por https://';
  if (url.username || url.password) return 'La dirección no puede llevar usuario ni contraseña';
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return isPrivateAddress(host) ? BLOCKED_MESSAGE : null;
  try {
    const found = await dns.promises.lookup(host, { all: true });
    if (!found.length) return 'No se encontró esa dirección';
    return found.some((a) => isPrivateAddress(a.address)) ? BLOCKED_MESSAGE : null;
  } catch {
    return 'No se encontró esa dirección';
  }
}
