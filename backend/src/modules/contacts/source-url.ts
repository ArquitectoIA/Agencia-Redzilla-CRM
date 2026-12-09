import { BadRequestException } from '@nestjs/common';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { IMPORT_LIMITS } from '../broadcasts/import-reader.js';

/** Un error de la fuente con un mensaje que se le puede mostrar tal cual a la persona. */
export class SourceError extends BadRequestException {
  constructor(
    message: string,
    readonly code: 'BAD_URL' | 'BLOCKED' | 'UNREACHABLE' | 'NOT_A_TABLE' | 'TOO_LARGE' | 'TIMEOUT' | 'FORBIDDEN',
  ) {
    super(message);
  }
}

export interface NormalizedSource {
  kind: 'GOOGLE_SHEET' | 'LINK';
  /** Lo que de verdad se descarga (para Google Sheets, la exportación a CSV). */
  fetchUrl: string;
}

/**
 * Entiende lo que pegó la persona. Una hoja de Google Sheets (`docs.google.com/spreadsheets/d/…`) se descarga como CSV, con la
 * pestaña (`gid`) del enlace si la trae; cualquier otro enlace http(s) se descarga tal cual.
 */
export function normalizeSourceUrl(raw: string): NormalizedSource {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SourceError('Ese enlace no es válido. Cópialo completo, empezando por https://', 'BAD_URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new SourceError('El enlace debe empezar por https://', 'BAD_URL');
  if (url.username || url.password) throw new SourceError('El enlace no puede llevar usuario ni contraseña', 'BAD_URL');

  if (url.hostname === 'docs.google.com') {
    const id = /^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(url.pathname)?.[1];
    if (!id) throw new SourceError('Ese enlace de Google no es de una hoja de cálculo (Sheets)', 'BAD_URL');
    const gid = /(?:[#&?]gid=)(\d+)/.exec(url.hash || url.search)?.[1] ?? url.searchParams.get('gid') ?? undefined;
    return { kind: 'GOOGLE_SHEET', fetchUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}` };
  }
  return { kind: 'LINK', fetchUrl: url.toString() };
}

/** ¿La dirección IP es de una red interna, del propio servidor o reservada? Esas nunca se visitan. */
export function isPrivateAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // compartida del operador (CGNAT)
      (a === 169 && b === 254) || // enlace local y metadatos de la nube
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224 // multidifusión y reservadas
    );
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === '::' || x === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x); // IPv4 dentro de IPv6
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith('ff'); // única local, enlace local, multidifusión
  }
  return true; // lo que no es una IP válida no se visita
}

/** `lookup` de red que se niega a conectar con direcciones privadas: se mira justo al conectar, así no sirve cambiar el DNS después. */
const safeLookup = ((hostname: string, options: dns.LookupOptions, callback: (...args: unknown[]) => void) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((a) => isPrivateAddress(a.address))) return callback(new SourceError('Ese enlace apunta a una dirección que no se puede visitar', 'BLOCKED'));
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}) as unknown as net.LookupFunction;

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20_000;

export interface FetchedFile {
  buffer: Buffer;
  contentType: string;
}

/** Descarga un archivo público: solo http(s) en sus puertos normales, sin ir a redes internas, con tope de tamaño y de tiempo. */
export async function fetchPublicFile(rawUrl: string, opts: { maxBytes?: number; timeoutMs?: number } = {}): Promise<FetchedFile> {
  const maxBytes = opts.maxBytes ?? IMPORT_LIMITS.maxBytes;
  const deadline = Date.now() + (opts.timeoutMs ?? TIMEOUT_MS);
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = new URL(current);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) throw new SourceError('El enlace no es válido', 'BAD_URL');
    if (url.port && url.port !== '80' && url.port !== '443') throw new SourceError('El enlace usa un puerto que no se permite', 'BLOCKED');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // Una IP escrita a mano no pasa por el DNS: se revisa aquí.
    if (net.isIP(host) && isPrivateAddress(host)) throw new SourceError('Ese enlace apunta a una dirección que no se puede visitar', 'BLOCKED');

    const result = await requestOnce(url, maxBytes, Math.max(1000, deadline - Date.now()));
    if ('redirect' in result) {
      current = new URL(result.redirect, url).toString();
      continue;
    }
    return result;
  }
  throw new SourceError('El enlace redirige demasiadas veces', 'UNREACHABLE');
}

function requestOnce(url: URL, maxBytes: number, timeoutMs: number): Promise<FetchedFile | { redirect: string }> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, { method: 'GET', lookup: safeLookup, timeout: timeoutMs, headers: { 'user-agent': 'RedzyContactSync/1.0', accept: 'text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*;q=0.5' } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        return resolve({ redirect: res.headers.location });
      }
      if (status === 401 || status === 403 || status === 404) {
        res.resume();
        return reject(new SourceError('No se pudo abrir el enlace. Si es una hoja de Google, compártela con «Cualquiera con el enlace» (lector)', 'FORBIDDEN'));
      }
      if (status < 200 || status >= 300) {
        res.resume();
        return reject(new SourceError(`El enlace respondió con un error (${status})`, 'UNREACHABLE'));
      }
      const declared = Number(res.headers['content-length']);
      if (declared > maxBytes) {
        res.resume();
        return reject(new SourceError('El archivo es demasiado grande (máximo 5 MB)', 'TOO_LARGE'));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy(new SourceError('El archivo es demasiado grande (máximo 5 MB)', 'TOO_LARGE'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const contentType = String(res.headers['content-type'] ?? '');
        // Una página web (por ejemplo, la de iniciar sesión de Google) no es una tabla.
        if (/text\/html/i.test(contentType) || /^\s*<(!doctype|html)/i.test(buffer.subarray(0, 200).toString('utf8'))) {
          return reject(new SourceError('El enlace abre una página web, no una tabla. Si es una hoja de Google, compártela con «Cualquiera con el enlace» (lector)', 'NOT_A_TABLE'));
        }
        resolve({ buffer, contentType });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new SourceError('El enlace tardó demasiado en responder', 'TIMEOUT')));
    req.on('error', (error) => reject(error instanceof SourceError ? error : new SourceError('No se pudo conectar con el enlace', 'UNREACHABLE')));
    req.end();
  });
}
