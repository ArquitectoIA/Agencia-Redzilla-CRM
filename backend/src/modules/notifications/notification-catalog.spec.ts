import { describe, expect, it } from 'vitest';
import { PREFERENCE_CATALOG, PREFERENCE_KEYS, catalogForRole, checkAllowed, effectiveValue } from './notification-catalog.js';

describe('catálogo de avisos', () => {
  it('tiene exactamente los cinco avisos de la spec', () => {
    expect(PREFERENCE_CATALOG.map((def) => def.key)).toEqual([...PREFERENCE_KEYS]);
  });

  it('valores por defecto: asignada, vencida e IA encendidas; mensajes solo los míos; contacto nuevo apagado (A2)', () => {
    const defaults = Object.fromEntries(PREFERENCE_CATALOG.map((def) => [def.key, def.default]));
    expect(defaults).toEqual({ assigned: 'ON', sla: 'ON', message: 'MINE', contact: 'OFF', handoff: 'ON', silencio: 'OFF' });
  });

  it('el aviso de entrega de chat nombra a Redzy (U7)', () => {
    expect(PREFERENCE_CATALOG.find((def) => def.key === 'handoff')!.label).toBe('Redzy me pasa una conversación');
  });

  it('cada valor por defecto es una opción que el catálogo ofrece', () => {
    for (const def of PREFERENCE_CATALOG) expect(def.options.map((o) => o.value)).toContain(def.default);
  });
});

describe('catalogForRole (A1)', () => {
  it('el asesor no ve «contacto nuevo» ni la opción «todos los chats»', () => {
    const items = catalogForRole('ADVISOR');
    expect(items.map((i) => i.key)).toEqual(['assigned', 'sla', 'message', 'handoff', 'silencio']);
    expect(items.find((i) => i.key === 'message')!.options.map((o) => o.value)).toEqual(['OFF', 'MINE']);
  });

  it.each(['OWNER', 'ADMIN', 'MANAGER'] as const)('%s ve los cinco avisos y puede elegir «todos los chats»', (role) => {
    const items = catalogForRole(role);
    expect(items).toHaveLength(6);
    expect(items.find((i) => i.key === 'message')!.options.map((o) => o.value)).toEqual(['OFF', 'MINE', 'ALL']);
  });

  it('el observador no recibe avisos', () => {
    expect(catalogForRole('VIEWER')).toEqual([]);
  });
});

describe('checkAllowed (A3)', () => {
  it('acepta lo que el rol puede elegir', () => {
    expect(checkAllowed('ADVISOR', 'message', 'MINE')).toBe('ok');
    expect(checkAllowed('MANAGER', 'message', 'ALL')).toBe('ok');
    expect(checkAllowed('MANAGER', 'contact', 'ON')).toBe('ok');
    expect(checkAllowed('ADVISOR', 'assigned', 'OFF')).toBe('ok');
  });

  it('clave desconocida y valor que el catálogo no ofrece son error de petición', () => {
    expect(checkAllowed('OWNER', 'inventado', 'ON')).toBe('unknown-key');
    expect(checkAllowed('OWNER', 'assigned', 'ALL')).toBe('invalid-value');
    expect(checkAllowed('OWNER', 'message', 'ON')).toBe('invalid-value');
    expect(checkAllowed('OWNER', 'contact', 'MINE')).toBe('invalid-value');
  });

  it('ofrecido pero no a ese rol es prohibido', () => {
    expect(checkAllowed('ADVISOR', 'message', 'ALL')).toBe('forbidden');
    expect(checkAllowed('ADVISOR', 'contact', 'ON')).toBe('forbidden');
    expect(checkAllowed('VIEWER', 'assigned', 'ON')).toBe('forbidden');
  });
});

describe('effectiveValue (A2, A5)', () => {
  it('sin fila guardada vale el valor por defecto', () => {
    expect(effectiveValue('ADVISOR', 'message', undefined)).toBe('MINE');
    expect(effectiveValue('MANAGER', 'contact', undefined)).toBe('OFF');
  });

  it('usa lo guardado cuando el rol lo permite', () => {
    expect(effectiveValue('MANAGER', 'message', 'ALL')).toBe('ALL');
    expect(effectiveValue('ADVISOR', 'sla', 'OFF')).toBe('OFF');
  });

  it('si bajaron a la persona a asesor, «todos los chats» se trata como «solo mis chats»', () => {
    expect(effectiveValue('ADVISOR', 'message', 'ALL')).toBe('MINE');
  });

  it('un aviso que el rol no puede recibir queda apagado, aunque haya algo guardado', () => {
    expect(effectiveValue('ADVISOR', 'contact', 'ON')).toBe('OFF');
    expect(effectiveValue('VIEWER', 'assigned', undefined)).toBe('OFF');
    expect(effectiveValue('VIEWER', 'message', 'MINE')).toBe('OFF');
  });
});
