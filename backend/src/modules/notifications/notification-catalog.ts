import type { AccountRole } from '../../generated/prisma/client.js';
import { MANAGE_ROLES, WRITE_ROLES } from '../../common/context/tenant-context.js';

/**
 * Catálogo cerrado de avisos que cada persona puede encender o apagar (spec avisos-configurables).
 * Es la única fuente de verdad: la pantalla lo recibe del servidor y el servidor lo usa para validar.
 */
export const PREFERENCE_KEYS = ['assigned', 'sla', 'message', 'contact', 'handoff', 'silencio'] as const;
export type PreferenceKey = (typeof PREFERENCE_KEYS)[number];

export const PREFERENCE_VALUES = ['ON', 'OFF', 'MINE', 'ALL'] as const;
export type PreferenceValue = (typeof PREFERENCE_VALUES)[number];

interface OptionDef {
  value: PreferenceValue;
  label: string;
  /** Roles que pueden elegir esta opción. Sin indicar, todos los que reciben el aviso. */
  roles?: AccountRole[];
}

export interface PreferenceDef {
  key: PreferenceKey;
  label: string;
  /** Roles que pueden recibir este aviso. El observador no recibe ninguno. */
  roles: AccountRole[];
  options: OptionDef[];
  default: PreferenceValue;
}

const YES_NO: OptionDef[] = [
  { value: 'ON', label: 'Sí' },
  { value: 'OFF', label: 'No' },
];

export const PREFERENCE_CATALOG: readonly PreferenceDef[] = [
  { key: 'assigned', label: 'Me asignan una conversación', roles: WRITE_ROLES, options: YES_NO, default: 'ON' },
  { key: 'sla', label: 'Se me vence una respuesta', roles: WRITE_ROLES, options: YES_NO, default: 'ON' },
  {
    key: 'message',
    label: 'Mensajes nuevos',
    roles: WRITE_ROLES,
    options: [
      { value: 'OFF', label: 'No avisarme' },
      { value: 'MINE', label: 'Solo los chats asignados a mí' },
      { value: 'ALL', label: 'Los mensajes de todos los chats', roles: MANAGE_ROLES },
    ],
    default: 'MINE',
  },
  { key: 'contact', label: 'Llega un contacto nuevo', roles: MANAGE_ROLES, options: YES_NO, default: 'OFF' },
  { key: 'handoff', label: 'La IA me pasa una conversación', roles: WRITE_ROLES, options: YES_NO, default: 'ON' },
  // Interruptor general: «Sí» silencia el tono y todos los avisos push de esta persona; los silencios por chat se conservan.
  { key: 'silencio', label: 'Silenciar todos los avisos y sonidos', roles: WRITE_ROLES, options: YES_NO, default: 'OFF' },
];

export function definitionOf(key: string): PreferenceDef | undefined {
  return PREFERENCE_CATALOG.find((def) => def.key === key);
}

/** Avisos que el rol puede recibir, con las opciones que ese rol puede elegir. */
export function catalogForRole(role: AccountRole): PreferenceDef[] {
  return PREFERENCE_CATALOG.filter((def) => def.roles.includes(role)).map((def) => ({
    ...def,
    options: def.options.filter((option) => !option.roles || option.roles.includes(role)),
  }));
}

export type Allowance = 'ok' | 'unknown-key' | 'invalid-value' | 'forbidden';

/**
 * ¿Puede este rol guardar este valor? Clave o valor que el catálogo no ofrece → error de petición;
 * ofrecido, pero no a ese rol («todos los chats» a un asesor, «contacto nuevo» a un asesor) → prohibido.
 */
export function checkAllowed(role: AccountRole, key: string, value: string): Allowance {
  const def = definitionOf(key);
  if (!def) return 'unknown-key';
  const option = def.options.find((o) => o.value === value);
  if (!option) return 'invalid-value';
  if (!def.roles.includes(role)) return 'forbidden';
  if (option.roles && !option.roles.includes(role)) return 'forbidden';
  return 'ok';
}

/**
 * Valor que se aplica de verdad al avisar: si la persona guardó algo que su rol actual ya no permite
 * (por ejemplo «todos los chats» y luego la bajaron a asesor), se usa lo más amplio que sí puede.
 * La fila guardada no se toca.
 */
export function effectiveValue(role: AccountRole, key: PreferenceKey, stored: string | undefined): PreferenceValue {
  const def = definitionOf(key)!;
  if (!def.roles.includes(role)) return 'OFF';
  if (stored === undefined) return def.default;
  if (checkAllowed(role, key, stored) === 'ok') return stored as PreferenceValue;
  if (key === 'message' && stored === 'ALL' && checkAllowed(role, key, 'MINE') === 'ok') return 'MINE';
  return def.default;
}
