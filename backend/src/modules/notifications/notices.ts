import type { PushPayload } from './web-push.client.js';

/**
 * Construye el contenido de cada aviso (catálogo de la spec avisos-configurables).
 * `label` es el contacto ya formateado («María López · +57 300 123 4567»).
 * Los avisos que abren una conversación (contacto nuevo, asignada, la IA te pasó) comparten etiqueta,
 * así el dispositivo muestra uno solo si coinciden.
 */
const url = (conversationId: string) => `/bandeja/${conversationId}`;
const openTag = (conversationId: string) => `open-${conversationId}`;

export function assignedNotice(conversationId: string, label: string): PushPayload {
  return {
    title: 'Nueva conversación asignada',
    body: `${label} espera tu respuesta.`,
    url: url(conversationId),
    tag: openTag(conversationId),
    conversationId,
  };
}

export function callMissedNotice(conversationId: string, label: string): PushPayload {
  return {
    title: 'Llamada sin atender',
    body: `${label} llamó por WhatsApp y no había nadie conectado.`,
    url: url(conversationId),
    tag: `call-${conversationId}`,
    conversationId,
  };
}

export function slaNotice(conversationId: string, label: string): PushPayload {
  return {
    title: 'Respuesta vencida',
    body: `La conversación con ${label} pasó a otro asesor por no responder a tiempo.`,
    url: url(conversationId),
    tag: `sla-${conversationId}`,
    conversationId,
  };
}

export function contactNotice(conversationId: string, label: string, firstMessage: string): PushPayload {
  return {
    title: 'Contacto nuevo',
    body: `${label}: ${firstMessage}`,
    url: url(conversationId),
    tag: openTag(conversationId),
    conversationId,
  };
}

export function handoffNotice(conversationId: string, label: string): PushPayload {
  return {
    title: 'Redzy te pasó una conversación',
    body: `${label} necesita una persona.`,
    url: url(conversationId),
    tag: openTag(conversationId),
    conversationId,
  };
}

/**
 * Mensajes nuevos: un solo aviso por conversación que se va actualizando con el número de mensajes sin leer
 * y las últimas líneas. `silent` lo decide quien lo envía: suena el primero de una ráfaga y los siguientes
 * actualizan el aviso sin sonar.
 */
export function messageNotice(conversationId: string, label: string, unreadCount: number, lines: string[], silent: boolean, badge?: number): PushPayload {
  return {
    ...(badge === undefined ? {} : { badge }),
    title: unreadCount > 1 ? `${label} · ${unreadCount} mensajes` : label,
    body: lines.join('\n'),
    url: url(conversationId),
    tag: `msg-${conversationId}`,
    conversationId,
    silent,
  };
}

export function webhookFailingNotice(subscriptionId: string, label: string, failures: number): PushPayload {
  return {
    title: 'Un webhook está fallando',
    body: `«${label}» falló ${failures} veces seguidas. Revísalo en Ajustes → API y webhooks.`,
    url: '/ajustes?tab=api',
    tag: `webhook-${subscriptionId}`,
  };
}

/** A5 · Un límite del plan llegó al 80 %. Lleva a Suscripción, donde se ven las barras de uso. */
export function limitWarningNotice(key: 'channels' | 'users' | 'contacts', used: number, max: number): PushPayload {
  const que = { channels: 'números de WhatsApp', users: 'personas del equipo', contacts: 'contactos activos' }[key];
  return {
    title: 'Vas llegando al límite de tu plan',
    body: `Usas ${used.toLocaleString('es-CO')} de ${max.toLocaleString('es-CO')} ${que}. Mira tu uso en Suscripción.`,
    url: '/suscripcion',
    tag: `limite-${key}`,
  };
}

/** A2 · Aviso de la prueba gratuita: el día 4 quedan 2 días y el día 5 es el último. Lleva a Suscripción para pagar. */
export function trialNotice(dia: 4 | 5): PushPayload {
  return {
    title: dia === 4 ? 'Tu prueba termina en 2 días' : 'Último día de tu prueba',
    body: dia === 4 ? 'Quedan 2 días de prueba. Paga y sigues sin perder nada.' : 'Es el último día de tu prueba. Paga para no quedarte sin acceso.',
    url: '/suscripcion',
    tag: `prueba-dia-${dia}`,
  };
}

/** A7 · Para el equipo de la plataforma: una cuenta pagó por primera vez y falta crear su grupo de soporte. Abre la pantalla «Soporte». */
export function soporteGrupoNotice(accountId: string, cuenta: string): PushPayload {
  return {
    title: 'Crear grupo de soporte',
    body: `${cuenta} acaba de pagar. Crea su grupo de WhatsApp y pega el enlace.`,
    url: '/admin/soporte',
    tag: `soporte-${accountId}`,
  };
}
