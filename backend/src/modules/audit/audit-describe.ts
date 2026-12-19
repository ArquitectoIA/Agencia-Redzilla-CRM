/**
 * G2 · Traduce una anotación del registro a una frase para el dueño. El `diff` guardado puede traer datos personales o ajustes
 * completos: aquí solo se leen las llaves que se sabe que son seguras y todo texto se corta. Lo demás nunca sale del servidor.
 */

export type Detalle = { etiqueta: string; valor: string };
export type AccionDescrita = { categoria: string; texto: string; detalle: Detalle[] };

/** Tipos de acción para el filtro. Una acción cae en la primera categoría cuyo prefijo coincide. */
export const CATEGORIAS: { id: string; etiqueta: string; prefijos: string[] }[] = [
  { id: 'etiquetas', etiqueta: 'Etiquetas', prefijos: ['person.tag.'] },
  { id: 'cobros', etiqueta: 'Cobros y plan', prefijos: ['person.plan.', 'person.payment.', 'account.plan', 'account.subscription'] },
  { id: 'contactos', etiqueta: 'Contactos', prefijos: ['person.', 'contacts.'] },
  { id: 'embudo', etiqueta: 'Embudo de ventas', prefijos: ['opportunity.', 'stage.', 'pipeline.'] },
  { id: 'difusiones', etiqueta: 'Difusiones', prefijos: ['broadcast.'] },
  { id: 'canales', etiqueta: 'Canales', prefijos: ['channel.'] },
  { id: 'plantillas', etiqueta: 'Plantillas', prefijos: ['template.'] },
  { id: 'automatizaciones', etiqueta: 'Flujos y secuencias', prefijos: ['automation.', 'sequence.'] },
  { id: 'equipo', etiqueta: 'Equipo', prefijos: ['member.'] },
  { id: 'integraciones', etiqueta: 'Integraciones', prefijos: ['webhook.', 'api_key.'] },
  { id: 'redzy', etiqueta: 'Redzy', prefijos: ['redzy.'] },
  { id: 'cuenta', etiqueta: 'Cuenta', prefijos: ['account.'] },
];

export const categoriaDe = (action: string): string => CATEGORIAS.find((c) => c.prefijos.some((p) => action.startsWith(p)))?.id ?? 'otros';

/**
 * Los prefijos que cubren una categoría para filtrar. Una categoría no se queda con lo que otra, más específica, ya se llevó
 * (p. ej. `person.` de Contactos no incluye las etiquetas): por eso se devuelven también los que hay que excluir.
 */
export const prefijosDe = (id: string): string[] | null => CATEGORIAS.find((c) => c.id === id)?.prefijos ?? null;

/** Prefijos de categorías anteriores a `id` en la lista: lo que, aun coincidiendo con un prefijo suyo, pertenece a otra. */
export const excluidosDe = (id: string): string[] => {
  const i = CATEGORIAS.findIndex((c) => c.id === id);
  return i <= 0 ? [] : CATEGORIAS.slice(0, i).flatMap((c) => c.prefijos);
};

const MAX = 80;
const txt = (v: unknown, max = MAX): string | undefined => {
  const s = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined;
  if (!s) return undefined;
  const limpio = s.replace(/\s+/g, ' ').trim();
  return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio || undefined;
};
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const dominio = (v: unknown): string | undefined => {
  try {
    return typeof v === 'string' ? new URL(v).hostname.slice(0, MAX) : undefined;
  } catch {
    return undefined;
  }
};
const comillas = (v: string | undefined, vacio: string) => (v ? `«${v}»` : vacio);
const det = (...pares: [string, string | undefined][]): Detalle[] => pares.filter((p): p is [string, string] => !!p[1]).map(([etiqueta, valor]) => ({ etiqueta, valor }));

const CAMPOS: Record<string, string> = {
  name: 'el nombre', firstName: 'el nombre', lastName: 'el apellido', city: 'la ciudad', gender: 'el género', language: 'el idioma', summary: 'el resumen',
  customFields: 'los datos adicionales', status: 'el estado', ownerId: 'el responsable', followUp: 'el seguimiento', assigneeIds: 'los asignados', email: 'el correo',
};
const ESTADOS: Record<string, string> = { LEAD: 'Prospecto', CUSTOMER: 'Cliente', ACTIVE: 'Activo', LOST: 'Perdido', INACTIVE: 'Inactivo' };
const ROLES: Record<string, string> = { OWNER: 'Propietario', ADMIN: 'Administrador', MANAGER: 'Gerente', ADVISOR: 'Asesor', OBSERVER: 'Observador' };
const TIPOS_REDZY: Record<string, string> = {
  TAG_CONTACTS: 'etiquetó contactos', MOVE_STAGE: 'movió contactos de etapa', CREATE_FOLLOWUP: 'creó seguimientos', SCHEDULE_MESSAGE: 'programó un mensaje',
};

/** Qué hizo, en pasado y sin nombre: «puso la etiqueta «VIP» a un contacto». Quien lo hizo se pone aparte. */
export function describirAccion(action: string, diffCrudo: unknown): AccionDescrita {
  const d: Record<string, unknown> = diffCrudo && typeof diffCrudo === 'object' && !Array.isArray(diffCrudo) ? (diffCrudo as Record<string, unknown>) : {};
  const categoria = categoriaDe(action);
  const dar = (texto: string, detalle: Detalle[] = []): AccionDescrita => ({ categoria, texto, detalle });

  switch (action) {
    case 'person.tag.added':
      return dar(`puso la etiqueta ${comillas(txt(d.tag), '')} a un contacto`.replace('  ', ' '), det(['Etiqueta', txt(d.tag)]));
    case 'person.tag.removed':
      return dar(`quitó la etiqueta ${comillas(txt(d.tag), '')} a un contacto`.replace('  ', ' '), det(['Etiqueta', txt(d.tag)]));
    case 'person.updated': {
      const campos = Object.keys(d).filter((k) => k in CAMPOS).map((k) => CAMPOS[k]);
      const unicos = [...new Set(campos)];
      const estado = typeof d.status === 'string' ? ESTADOS[d.status] : undefined;
      return dar(unicos.length ? `cambió ${unicos.join(', ')} de un contacto` : 'editó datos de un contacto', det(['Campos', unicos.join(', ') || undefined], ['Estado nuevo', estado]));
    }
    case 'person.email.updated':
      return dar(d.hasEmail ? 'actualizó el correo de un contacto' : 'quitó el correo de un contacto');
    case 'person.merged':
      return dar('unió dos contactos repetidos');
    case 'person.deleted':
      return dar(`eliminó ${num(d.count) ?? 1} ${num(d.count) === 1 || num(d.count) === undefined ? 'contacto' : 'contactos'}`, det(['Contactos', txt(num(d.count))]));
    case 'person.call.logged':
      return dar('registró una llamada', det(['Resultado', txt(d.outcome)]));
    case 'person.call.updated':
      return dar('completó el registro de una llamada');
    case 'person.call.removed':
      return dar('quitó el registro de una llamada');
    case 'person.plan.created':
      return dar(`agregó el cobro ${comillas(txt(d.name), '')} a un contacto`.replace('  ', ' '), det(['Cobro', txt(d.name)], ['Valor', num(d.amount) !== undefined ? `${num(d.amount)} ${txt(d.currency, 5) ?? ''}`.trim() : undefined]));
    case 'person.plan.updated':
      return dar(`cambió el cobro ${comillas(txt(d.name), '')} de un contacto`.replace('  ', ' '), det(['Cobro', txt(d.name)]));
    case 'person.plan.removed':
      return dar(`quitó el cobro ${comillas(txt(d.name), '')} de un contacto`.replace('  ', ' '), det(['Cobro', txt(d.name)]));
    case 'person.payment.recorded':
      return dar(`registró un pago en ${comillas(txt(d.plan), 'un cobro')}`, det(['Cobro', txt(d.plan)], ['Valor', num(d.amount) !== undefined ? `${num(d.amount)} ${txt(d.currency, 5) ?? ''}`.trim() : undefined]));
    case 'person.payment.undone':
      return dar(`deshizo un pago en ${comillas(txt(d.plan), 'un cobro')}`, det(['Cobro', txt(d.plan)]));
    case 'contacts.bulk':
      return dar(`hizo un cambio masivo en contactos (${num(d.changed) ?? 0} cambiados)`, det(['Revisados', txt(num(d.matched))], ['Cambiados', txt(num(d.changed))]));
    case 'contacts.exported':
      return dar('exportó contactos', det(['Archivo', txt(d.file)]));
    case 'contacts.imported':
      return dar(`importó contactos (${num(d.created) ?? 0} nuevos)`, det(['Aceptados', txt(num(d.accepted))], ['Nuevos', txt(num(d.created))], ['Rechazados', txt(num(d.rejected))]));
    case 'contacts.import.undone':
      return dar('deshizo una carga de contactos', det(['Eliminados', txt(num(d.deleted))], ['Conservados', txt(num(d.kept))]));
    case 'contacts.source.created':
      return dar('conectó una fuente de contactos');
    case 'contacts.source.updated':
      return dar('cambió una fuente de contactos');
    case 'contacts.source.removed':
      return dar('quitó una fuente de contactos');

    case 'opportunity.moved':
      return dar(`movió una venta de ${comillas(txt(d.from), 'una etapa')} a ${comillas(txt(d.to), 'otra')}`, det(['Desde', txt(d.from)], ['Hasta', txt(d.to)]));
    case 'opportunity.removed':
      return dar('quitó una venta del embudo');
    case 'opportunity.bulk_moved':
      return dar(`movió ${num(d.count) ?? 'varias'} ventas a ${comillas(txt(d.to), 'otra etapa')}`, det(['Hasta', txt(d.to)], ['Ventas', txt(num(d.count))]));
    case 'stage.deleted':
      return dar(`eliminó la etapa ${comillas(txt(d.name), '')}`.trim(), det(['Etapa', txt(d.name)], ['Ventas', txt(num(d.count))]));
    case 'stage.bulk_moved':
      return dar(`movió ${num(d.count) ?? 'varias'} ventas de ${comillas(txt(d.from), 'una etapa')} a ${comillas(txt(d.to), 'otra')}`, det(['Desde', txt(d.from)], ['Hasta', txt(d.to)]));
    case 'stage.bulk_restored':
      return dar(`devolvió ${num(d.count) ?? 'varias'} ventas a ${comillas(txt(d.to), 'su etapa')}`, det(['Hasta', txt(d.to)]));
    case 'pipeline.deleted':
      return dar(`eliminó el embudo ${comillas(txt(d.name), '')}`.trim(), det(['Embudo', txt(d.name)], ['Ventas', txt(num(d.opportunities))]));

    case 'broadcast.created':
      return dar('creó una difusión');
    case 'broadcast.started':
      return dar('inició el envío de una difusión');
    case 'broadcast.canceled':
      return dar('canceló una difusión', det(['Motivo', txt(d.reason)]));
    case 'channel.created':
      return dar(`conectó un canal ${txt(d.type, 20) ?? ''}`.trim(), det(['Canal', txt(d.name)]));
    case 'channel.reconnected':
      return dar('volvió a conectar un canal de WhatsApp');
    case 'channel.calls_settings_updated':
      return dar('cambió los ajustes de llamadas de un canal');
    case 'template.created':
      return dar(`creó la plantilla ${comillas(txt(d.name), '')}`.trim(), det(['Plantilla', txt(d.name)]));
    case 'template.updated':
      return dar(`cambió la plantilla ${comillas(txt(d.name), '')}`.trim(), det(['Plantilla', txt(d.name)]));
    case 'template.deleted':
      return dar(`eliminó la plantilla ${comillas(txt(d.name), '')}`.trim(), det(['Plantilla', txt(d.name)]));
    case 'template.media_updated':
    case 'template.media_removed':
      return dar(`${action.endsWith('updated') ? 'cambió' : 'quitó'} el archivo de la plantilla ${comillas(txt(d.name), '')}`.trim(), det(['Plantilla', txt(d.name)]));

    case 'automation.created':
      return dar(`creó el flujo ${comillas(txt(d.name), '')}`.trim(), det(['Flujo', txt(d.name)]));
    case 'automation.updated':
      return dar(typeof d.isActive === 'boolean' ? `${d.isActive ? 'activó' : 'desactivó'} un flujo` : 'cambió un flujo');
    case 'sequence.create':
      return dar('creó una secuencia');
    case 'sequence.update':
      return dar(typeof d.isActive === 'boolean' ? `${d.isActive ? 'activó' : 'pausó'} una secuencia` : 'cambió una secuencia');
    case 'sequence.delete':
      return dar('eliminó una secuencia');

    case 'member.invited':
      return dar(`invitó a una persona al equipo${typeof d.role === 'string' && ROLES[d.role] ? ` como ${ROLES[d.role].toLowerCase()}` : ''}`, det(['Cargo', typeof d.role === 'string' ? ROLES[d.role] : undefined]));
    case 'member.updated':
      return dar('cambió el cargo o los permisos de una persona del equipo', det(['Cargo nuevo', typeof d.role === 'string' ? ROLES[d.role] : undefined]));

    case 'webhook.created':
      return dar('creó un aviso a otro sistema', det(['Dirección', dominio(d.url)]));
    case 'webhook.updated':
      return dar('cambió un aviso a otro sistema');
    case 'webhook.deleted':
      return dar('eliminó un aviso a otro sistema');
    case 'api_key.created':
      return dar(`creó la llave de API ${comillas(txt(d.name), '')}`.trim(), det(['Llave', txt(d.name)]));
    case 'api_key.revoked':
      return dar(`revocó la llave de API ${comillas(txt(d.name), '')}`.trim(), det(['Llave', txt(d.name)]));

    case 'redzy.action.executed': {
      const titulo = txt(d.title, 100);
      const tipo = typeof d.type === 'string' ? TIPOS_REDZY[d.type] : undefined;
      const hizo = titulo ?? tipo ?? 'hizo una acción';
      return dar(`${hizo}${num(d.changed) !== undefined ? ` (${num(d.changed)} ${num(d.changed) === 1 ? 'afectado' : 'afectados'})` : ''}`, det(['Acción', titulo ?? tipo], ['Afectados', txt(num(d.changed))]));
    }
    case 'redzy.action.undone':
      return dar('deshizo una acción de Redzy', det(['Devueltos', txt(num(d.undone))]));

    case 'account.created':
    case 'account.self_registered':
      return dar('creó la cuenta');
    case 'account.settings_updated':
      return dar('cambió los ajustes de la cuenta');
    case 'account.plan_changed':
      return dar('cambió el plan de la cuenta', det(['Plan', txt(d.plan, 30)]));
    case 'account.plan_due_changed':
    case 'account.plan_period_changed':
      return dar('cambió el periodo del plan');
    case 'account.subscription_paid':
      return dar('registró el pago de la suscripción', det(['Plan', txt(d.plan, 30)]));
    default:
      return dar('hizo un cambio');
  }
}
