import { createHmac } from 'node:crypto';

/** B1 · Conexión guiada. El código que entrega el asistente de Meta se cambia aquí, en el servidor, por el token del cliente. */

export type MetaConexionCodigo = 'CODIGO' | 'NUMERO' | 'VARIOS' | 'SIN_NUMERO' | 'ACTIVAR' | 'SUSCRIBIR' | 'META';

/** Error de Meta ya traducido: el mensaje es para la persona y nunca lleva el secreto, el código ni el token. */
export class MetaConexionError extends Error {
  constructor(
    readonly codigo: MetaConexionCodigo,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export type EntradaMeta = {
  /** `authResponse.code` del asistente: vale una sola vez y unos minutos. */
  code: string;
  wabaId: string;
  /** El asistente de coexistencia solo entrega la cuenta: el número se lee de Meta. */
  phoneNumberId?: string;
  /** PIN ya guardado de este número (al reconectar): se reutiliza para que Meta no lo rechace por ser distinto. */
  pin?: string;
};

export type AjustesMeta = { appId: string; appSecret: string; version: string };

export type ConexionMeta = {
  accessToken: string;
  wabaId: string;
  phoneNumberId: string;
  /** Solo dígitos, con el código del país (la llave limpia que usan B2, B3 y E4). */
  numero: string;
  nombre: string;
  coexistencia: boolean;
  /** PIN de verificación en dos pasos que Redzy puso al registrar el número. No existe en coexistencia. */
  pin?: string;
};

const PASOS: Record<'CODIGO' | 'NUMERO' | 'ACTIVAR' | 'SUSCRIBIR', string> = {
  CODIGO: 'Meta no aceptó la conexión (el permiso venció o ya se usó). Vuelve a tocar «Conectar WhatsApp».',
  NUMERO: 'No pudimos leer tu número en Meta.',
  ACTIVAR: 'Meta no pudo activar tu número.',
  SUSCRIBIR: 'No pudimos dejar tu cuenta de WhatsApp lista para recibir mensajes.',
};

type Respuesta = { ok: boolean; cuerpo: Record<string, unknown> };

/**
 * PIN de seis dígitos de un número, siempre el mismo para el mismo número y la misma app: si registrar sale bien pero algo falla
 * antes de guardar, el reintento vuelve a calcular el mismo PIN y Meta lo acepta (otro PIN daría «PIN distinto», código 133005).
 */
export const pinDelNumero = (phoneNumberId: string, appSecret: string) =>
  String(createHmac('sha256', appSecret).update(`redzy:pin:${phoneNumberId}`).digest().readUInt32BE(0) % 1_000_000).padStart(6, '0');

export async function conectarConMeta(entrada: EntradaMeta, ajustes: AjustesMeta, fetchFn: typeof fetch = fetch): Promise<ConexionMeta> {
  const base = `https://graph.facebook.com/${ajustes.version}`;
  const secretos = [ajustes.appSecret, entrada.code];
  const limpiar = (texto: string) => secretos.reduce((t, s) => (s.length >= 8 ? t.split(s).join('«oculto»') : t), texto).slice(0, 240);

  const llamar = async (paso: keyof typeof PASOS, url: string, init: RequestInit = {}, token?: string): Promise<Respuesta> => {
    let res: Response;
    try {
      res = await fetchFn(url, {
        ...init,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers as Record<string, string> | undefined) },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new MetaConexionError('META', 'No pudimos hablar con Meta. Inténtalo de nuevo en un momento.');
    }
    const cuerpo = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const error = (cuerpo.error ?? {}) as { message?: string; error_user_msg?: string };
      const motivo = limpiar(error.error_user_msg ?? error.message ?? '');
      const detalle = motivo ? ` Motivo de Meta: ${motivo}` : '';
      throw new MetaConexionError(paso, `${PASOS[paso]}${detalle}`);
    }
    return { ok: true, cuerpo };
  };
  const leer = (campo: string, cuerpo: Record<string, unknown>) => (typeof cuerpo[campo] === 'string' ? (cuerpo[campo] as string) : undefined);

  // 1) Código → token. Por POST: el secreto y el código viajan en el cuerpo, no en una dirección que se pueda registrar.
  const canje = await llamar('CODIGO', `${base}/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: ajustes.appId, client_secret: ajustes.appSecret, code: entrada.code }).toString(),
  });
  const accessToken = leer('access_token', canje.cuerpo);
  if (!accessToken) throw new MetaConexionError('CODIGO', PASOS.CODIGO);
  secretos.push(accessToken);

  // 2) El número: debe ser de esa cuenta de WhatsApp. Si el token no la alcanza, Meta ya lo rechaza aquí.
  const lista = await llamar('NUMERO', `${base}/${encodeURIComponent(entrada.wabaId)}/phone_numbers?fields=id&limit=100`, {}, accessToken);
  const ids = ((lista.cuerpo.data ?? []) as { id?: string }[]).map((n) => n.id).filter((id): id is string => Boolean(id));
  let phoneNumberId = entrada.phoneNumberId;
  if (phoneNumberId) {
    if (!ids.includes(phoneNumberId)) throw new MetaConexionError('NUMERO', `${PASOS.NUMERO} Ese número no pertenece a la cuenta que elegiste.`);
  } else if (ids.length === 1) {
    phoneNumberId = ids[0];
  } else if (ids.length === 0) {
    throw new MetaConexionError('SIN_NUMERO', 'Tu cuenta de WhatsApp aún no tiene un número. Termina de agregarlo en el asistente de Meta.');
  } else {
    throw new MetaConexionError('VARIOS', 'Tu cuenta de WhatsApp tiene varios números. Escribe a asistencia para elegir cuál conectar.');
  }

  const ficha = await llamar(
    'NUMERO',
    `${base}/${encodeURIComponent(phoneNumberId!)}?fields=display_phone_number,verified_name,is_on_biz_app,platform_type`,
    {},
    accessToken,
  );
  // Manda Meta, no el navegador: solo es coexistencia si Meta dice que el número está en la app del teléfono.
  const coexistencia = ficha.cuerpo.is_on_biz_app === true;
  const numero = (leer('display_phone_number', ficha.cuerpo) ?? '').replace(/\D/g, '');
  const nombre = (leer('verified_name', ficha.cuerpo) ?? '').trim();
  // Sin número visible no hay con qué identificar la línea (B2, B3 y E4 lo usan): no se da por conectada.
  if (!numero) throw new MetaConexionError('NUMERO', `${PASOS.NUMERO} Meta no entregó el número de teléfono.`);

  // 3) Dejar el número funcionando. En coexistencia el número ya está registrado y no se toca.
  let pin: string | undefined;
  if (!coexistencia) {
    pin = entrada.pin && /^\d{6}$/.test(entrada.pin) ? entrada.pin : pinDelNumero(phoneNumberId!, ajustes.appSecret);
    await llamar(
      'ACTIVAR',
      `${base}/${encodeURIComponent(phoneNumberId!)}/register`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', pin }) },
      accessToken,
    );
  }
  // 4) Sin esta suscripción Meta no avisa de los mensajes: se vería «Conectado» sin recibir nada.
  await llamar('SUSCRIBIR', `${base}/${encodeURIComponent(entrada.wabaId)}/subscribed_apps`, { method: 'POST' }, accessToken);

  return { accessToken, wabaId: entrada.wabaId, phoneNumberId: phoneNumberId!, numero, nombre, coexistencia, ...(pin ? { pin } : {}) };
}

/**
 * B2 · Pide a Meta el historial de la app WhatsApp Business del teléfono (hasta 180 días). Meta solo lo entrega si se pide UNA vez y
 * dentro de las 24 h siguientes a conectar; los mensajes llegan después por el webhook `history`. Nunca lanza: si no se pudo, el
 * número sigue conectado y la pantalla lo cuenta. El token va en la cabecera y no sale en ningún texto.
 */
export async function pedirHistorial(
  datos: { phoneNumberId: string; accessToken: string; version: string },
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true; requestId?: string } | { ok: false; motivo: string }> {
  try {
    const res = await fetchFn(`https://graph.facebook.com/${datos.version}/${encodeURIComponent(datos.phoneNumberId)}/smb_app_data`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${datos.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', sync_type: 'history' }),
      signal: AbortSignal.timeout(15_000),
    });
    const cuerpo = (await res.json().catch(() => ({}))) as { request_id?: string; error?: { message?: string } };
    if (!res.ok) return { ok: false, motivo: (cuerpo.error?.message ?? `Meta respondió ${res.status}`).split(datos.accessToken).join('«oculto»').slice(0, 240) };
    return { ok: true, ...(cuerpo.request_id ? { requestId: cuerpo.request_id } : {}) };
  } catch {
    return { ok: false, motivo: 'No pudimos hablar con Meta.' };
  }
}
