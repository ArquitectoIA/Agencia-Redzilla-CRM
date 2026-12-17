import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AiDailyCapExceededError, AiUnavailableError } from '../ai/ai-gateway.service.js';
import { proponerComoRedzy } from '../ai/providers/mock-redzy.js';
import { construirSistema } from './redzy.prompts.js';
import { RedzyService } from './redzy.service.js';
import type { Propuesta } from './redzy.schemas.js';

type Rol = 'OWNER' | 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER';
const manana = new Date(Date.now() + 86_400_000).toISOString();

function setup(propuesta: Propuesta | Error, o: { role?: Rol; total?: number; contactos?: { id: string; name: string }[]; stageKind?: string; enEtapa?: number; chats?: { id: string; person: { name: string } }[]; ventanaAbre?: boolean; expira?: Date; canSend?: boolean; pendiente?: boolean } = {}) {
  const run = vi.fn(async (_c: Record<string, unknown>, _r: Record<string, unknown>) => {
    if (propuesta instanceof Error) throw propuesta;
    return { data: propuesta, text: JSON.stringify(propuesta) };
  });
  const gateway = { run };
  const tags = { list: vi.fn(async () => [{ id: 't1', name: 'Interesados' }, { id: 't2', name: 'Pregunta precio' }]) };
  const list = vi.fn(async (p: { search?: string }) => {
    if (p.search === 'ana') return { items: o.contactos ?? [{ id: 'p1', name: 'Ana Pérez' }], total: null };
    return { items: (o.contactos ?? [{ id: 'p1', name: 'Ana Pérez' }, { id: 'p2', name: 'Luis Gómez' }]).slice(0, 2), total: o.total ?? 14 };
  });
  const identity = { list };
  const bulkRun = vi.fn(async () => ({ matched: 14, changed: 12 }));
  const moveAll = vi.fn(async () => ({ moved: 3 }));
  const pipeline = {
    pipelines: vi.fn(async () => [{ id: 'pl1', stages: [{ id: 's1', name: 'Nuevo', kind: 'OPEN' }, { id: 's2', name: 'Interesado', kind: 'OPEN' }, { id: 's3', name: 'Ganado', kind: o.stageKind ?? 'WON' }] }]),
    list: vi.fn(async () => Array.from({ length: o.enEtapa ?? 3 }, (_, i) => ({ stageId: 's1', title: `Op ${i}` }))),
    moveAllFromStage: moveAll,
  };
  const tasks = { counts: vi.fn(async () => ({ overdue: 2, today: 4, upcoming: 1 })), create: vi.fn(async () => ({ id: 'k1' })) };
  const audit = { log: vi.fn(async () => undefined) };
  const chats = o.chats ?? [{ id: 'c1', person: { name: 'Ana Pérez' } }];
  const inbox = {
    list: vi.fn(async () => ({ items: chats, nextCursor: null })),
    get: vi.fn(async () => ({ send: { canSend: o.canSend ?? true, reason: 'BLOCKED' }, window: { applies: true, isOpen: o.ventanaAbre ?? true, expiresAt: o.expira ?? new Date(Date.now() + 20 * 3_600_000) } })),
  };
  const scheduleText = vi.fn(async () => ({ id: 'r1' }));
  const reminders = { activeText: vi.fn(async () => (o.pendiente ? { id: 'old' } : null)), scheduleText };
  const templates = { list: vi.fn(async () => [{ name: 'bienvenida', body: 'Hola, gracias por escribirnos.', status: 'APPROVED' }, { name: 'borrador', body: 'x', status: 'PENDING' }]) };
  const service = new RedzyService(gateway as never, tags as never, identity as never, { run: bulkRun } as never, pipeline as never, tasks as never, audit as never, inbox as never, reminders as never, templates as never);
  const as = <T,>(fn: () => Promise<T>, role: Rol = o.role ?? 'OWNER') => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, run, list, bulkRun, moveAll, pipeline, tasks, audit, as, inbox, scheduleText };
}

const etiquetar: Propuesta = { message: 'Etiqueto.', needsClarification: false, actions: [{ type: 'TAG_CONTACTS', tagName: 'interesados', fromTagName: 'pregunta precio', withinDays: 7 }] };

describe('Redzy · entender la frase', () => {
  it('pide la IA con la cuenta de quien pregunta y la tarea «Resumir» (consumo interno)', async () => {
    const { service, run, as } = setup(etiquetar);
    await as(() => service.pedir({ text: 'Etiqueta como interesados' }));
    expect(run.mock.calls[0][0]).toEqual({ accountId: 'acc-1', task: 'SUMMARIZE' });
    expect(String(run.mock.calls[0][1].system)).toContain('Interesados');
  });

  it('el observador no puede pedirle nada', async () => {
    const { service, run, as } = setup(etiquetar, { role: 'VIEWER' });
    await expect(as(() => service.pedir({ text: 'hola' }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(run).not.toHaveBeenCalled();
  });

  it('si no entiende, pregunta y no propone nada', async () => {
    const { service, as } = setup({ message: '¿A quiénes?', needsClarification: true, actions: [] });
    const plan = await as(() => service.pedir({ text: 'haz algo' }));
    expect(plan).toEqual({ message: '¿A quiénes?', needsClarification: true, items: [] });
  });

  it('«tope agotado» y «sin IA» son avisos distintos, con los textos que ya hay', async () => {
    const tope = setup(new AiDailyCapExceededError(['x']));
    await expect(tope.as(() => tope.service.pedir({ text: 'hola' }))).rejects.toThrow('Redzy agotó su tope de hoy');
    const sinIa = setup(new AiUnavailableError(['x']));
    const err = await sinIa.as(() => sinIa.service.pedir({ text: 'hola' })).catch((e) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err.message).toBe('Redzy no está disponible');
  });
});

describe('Redzy · vista previa', () => {
  it('etiquetar: a cuántos afecta, dos ejemplos y lo que se ejecutará con ids de la cuenta', async () => {
    const { service, as } = setup(etiquetar);
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0]).toMatchObject({ type: 'TAG_CONTACTS', count: 14, examples: ['Ana Pérez', 'Luis Gómez'], blocked: null });
    expect(items[0].approved).toMatchObject({ type: 'TAG_CONTACTS', tagId: 't1', filter: { tagIds: ['t2'] } });
    expect(items[0].warnings).toEqual([]);
  });

  it('una etiqueta que no existe no se inventa: queda bloqueada con la razón', async () => {
    const { service, as } = setup({ ...etiquetar, actions: [{ type: 'TAG_CONTACTS', tagName: 'VIP' }] });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0].approved).toBeNull();
    expect(items[0].blocked).toContain('No existe la etiqueta «VIP»');
  });

  it('elegir a quiénes por una etiqueta que no existe no ensancha la tarea: queda bloqueada, y sin filtro avisa que son todos', async () => {
    const mala = setup({ ...etiquetar, actions: [{ type: 'TAG_CONTACTS', tagName: 'interesados', fromTagName: 'Inventada' }] });
    const r = await mala.as(() => mala.service.pedir({ text: 'x' }));
    expect(r.items[0].approved).toBeNull();
    expect(r.items[0].blocked).toContain('No existe la etiqueta «Inventada»');
    const todos = setup({ ...etiquetar, actions: [{ type: 'TAG_CONTACTS', tagName: 'interesados' }] });
    expect((await todos.as(() => todos.service.pedir({ text: 'x' }))).items[0].warnings).toEqual(['No pusiste ningún filtro: son todos tus contactos.']);
  });

  it('lo que la persona no puede hacer a mano, Redzy tampoco: un asesor no etiqueta en masa', async () => {
    const { service, list, as } = setup(etiquetar, { role: 'ADVISOR' });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0].approved).toBeNull();
    expect(items[0].blocked).toContain('Tu rol no puede');
    expect(list).not.toHaveBeenCalled();
  });

  it('mover de etapa: cuenta a quiénes y se niega a cerrar como ganadas', async () => {
    const mover: Propuesta = { message: 'm', needsClarification: false, actions: [{ type: 'MOVE_STAGE', fromStage: 'nuevo', toStage: 'interesado' }] };
    const ok = setup(mover);
    const { items } = await ok.as(() => ok.service.pedir({ text: 'x' }));
    expect(items[0]).toMatchObject({ count: 3, approved: { type: 'MOVE_STAGE', fromStageId: 's1', toStageId: 's2' } });
    const cerrar = setup({ ...mover, actions: [{ type: 'MOVE_STAGE', fromStage: 'Nuevo', toStage: 'Ganado' }] });
    const r = await cerrar.as(() => cerrar.service.pedir({ text: 'x' }));
    expect(r.items[0].approved).toBeNull();
    expect(r.items[0].blocked).toContain('una por una');
  });

  it('seguimiento: fecha pasada o contacto ambiguo no se ejecutan', async () => {
    const pasada = setup({ message: 'm', needsClarification: false, actions: [{ type: 'CREATE_FOLLOWUP', title: 'Llamar', dueAt: '2020-01-01T10:00:00-05:00' }] });
    expect((await pasada.as(() => pasada.service.pedir({ text: 'x' }))).items[0].blocked).toContain('ya pasó');
    const varios = setup({ message: 'm', needsClarification: false, actions: [{ type: 'CREATE_FOLLOWUP', title: 'Llamar', dueAt: manana, contactSearch: 'ana' }] }, { contactos: [{ id: 'p1', name: 'Ana A' }, { id: 'p2', name: 'Ana B' }] });
    expect((await varios.as(() => varios.service.pedir({ text: 'x' }))).items[0].blocked).toContain('varios contactos');
  });

  it('abrir difusión: solo deja la pantalla llena y avisa que no se envía sola', async () => {
    const { service, as } = setup({ message: 'm', needsClarification: false, actions: [{ type: 'OPEN_BROADCAST', name: 'Promo de diciembre', tagName: 'interesados' }] });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0].href).toBe('/difusiones/nueva?nombre=Promo+de+diciembre&etiqueta=t1');
    expect(items[0].approved).toBeNull();
    expect(items[0].warnings[0]).toContain('la envías o la programas');
    const abrirFlujo = setup({ message: 'm', needsClarification: false, actions: [{ type: 'OPEN_FLOW', name: 'Bienvenida' }] });
    expect((await abrirFlujo.as(() => abrirFlujo.service.pedir({ text: 'x' }))).items[0].href).toBe('/automatizaciones/nueva?nombre=Bienvenida');
  });

  it('resumen del día: usa las cuentas de la plataforma y no pide «sí»', async () => {
    const { service, as } = setup({ message: 'm', needsClarification: false, actions: [{ type: 'DAY_SUMMARY' }] });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0].examples[0]).toBe('2 seguimientos vencidos');
    expect(items[0].approved).toBeNull();
  });
});

describe('Redzy · ejecutar tras el «sí»', () => {
  const tag = { action: { type: 'TAG_CONTACTS' as const, tagId: 't1', filter: { tagIds: ['t2'] } } };

  it('etiqueta con el servicio de acciones masivas y deja la auditoría con quién aprobó', async () => {
    const { service, bulkRun, audit, as } = setup(etiquetar);
    const r = await as(() => service.ejecutar(tag));
    expect(bulkRun).toHaveBeenCalledWith({ filter: { tagIds: ['t2'], dateField: undefined }, action: { type: 'addTag', tagId: 't1' } });
    expect(r).toMatchObject({ ok: true, changed: 12 });
    expect(audit.log).toHaveBeenCalledWith('redzy.action.executed', 'Redzy', undefined, { type: 'TAG_CONTACTS', changed: 12, approvedBy: 'u1' });
  });

  it('repite los roles: un asesor no ejecuta el etiquetado masivo aunque mande la orden a mano', async () => {
    const { service, bulkRun, as } = setup(etiquetar, { role: 'ADVISOR' });
    await expect(as(() => service.ejecutar(tag))).rejects.toBeInstanceOf(ForbiddenException);
    expect(bulkRun).not.toHaveBeenCalled();
  });

  it('una etiqueta de otra cuenta no pasa: el servicio la rechaza y no queda auditoría', async () => {
    const { service, bulkRun, audit, as } = setup(etiquetar);
    bulkRun.mockRejectedValueOnce(new BadRequestException('La etiqueta elegida no existe'));
    await expect(as(() => service.ejecutar({ action: { ...tag.action, tagId: 'de-otra-cuenta' } }))).rejects.toBeInstanceOf(BadRequestException);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('mueve de etapa y crea el seguimiento a nombre de quien lo aprobó', async () => {
    const m = setup(etiquetar);
    expect(await m.as(() => m.service.ejecutar({ action: { type: 'MOVE_STAGE', fromStageId: 's1', toStageId: 's2' } }))).toMatchObject({ changed: 3 });
    expect(m.moveAll).toHaveBeenCalledWith('s1', 's2');
    const t = setup(etiquetar);
    await t.as(() => t.service.ejecutar({ action: { type: 'CREATE_FOLLOWUP', title: 'Llamar', dueAt: manana, personId: 'p1' } }));
    expect(t.tasks.create).toHaveBeenCalledWith({ title: 'Llamar', dueAt: manana, personId: 'p1', assigneeId: 'u1', kind: 'SEGUIMIENTO' });
  });
});

const programar = (cuando = new Date(Date.now() + 3_600_000).toISOString()): Propuesta => ({ message: 'Lo programo.', needsClarification: false, actions: [{ type: 'SCHEDULE_MESSAGE', contactSearch: 'ana', body: 'Hola Ana, ¿pudiste verlo?', sendAt: cuando }] });

describe('Redzy · programar un mensaje y sugerir plantilla', () => {
  it('programar: muestra el texto, la hora y lo que se ejecutará con el chat de la cuenta', async () => {
    const { service, as } = setup(programar());
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0]).toMatchObject({ type: 'SCHEDULE_MESSAGE', count: 1, blocked: null, approved: { type: 'SCHEDULE_MESSAGE', conversationId: 'c1', body: 'Hola Ana, ¿pudiste verlo?' } });
    expect(items[0].examples[0]).toContain('Hola Ana');
  });

  it('avisa si ya había un mensaje programado en ese chat (lo reemplaza)', async () => {
    const { service, as } = setup(programar(), { pendiente: true });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0].warnings.join(' ')).toContain('lo reemplaza');
  });

  it('no programa texto libre con la ventana de 24 h cerrada', async () => {
    const { service, as } = setup(programar(), { ventanaAbre: false });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0]).toMatchObject({ approved: null });
    expect(items[0].blocked).toContain('ventana de 24 h');
  });

  it('no programa para una hora después de que cierra la ventana', async () => {
    const { service, as } = setup(programar(), { expira: new Date(Date.now() + 30 * 60_000) });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0].blocked).toContain('cierra la ventana');
  });

  it('no programa en el pasado, ni sin nadie, ni si hay varios chats', async () => {
    const pasado = setup(programar(new Date(Date.now() - 3_600_000).toISOString()));
    expect((await pasado.as(() => pasado.service.pedir({ text: 'x' }))).items[0].blocked).toContain('ya pasó');
    const nadie = setup(programar(), { chats: [] });
    expect((await nadie.as(() => nadie.service.pedir({ text: 'x' }))).items[0].blocked).toContain('No encontré');
    const varios = setup(programar(), { chats: [{ id: 'c1', person: { name: 'Ana' } }, { id: 'c2', person: { name: 'Ana María' } }] });
    expect((await varios.as(() => varios.service.pedir({ text: 'x' }))).items[0].blocked).toContain('varios chats');
  });

  it('si el chat no deja enviar, dice el motivo de siempre', async () => {
    const { service, as } = setup(programar(), { canSend: false });
    const { items } = await as(() => service.pedir({ text: 'x' }));
    expect(items[0].blocked).toContain('bloqueado');
    expect(items[0].approved).toBeNull();
  });

  it('el observador no programa; el asesor sí', async () => {
    const a = setup(programar(), { role: 'ADVISOR' });
    expect((await a.as(() => a.service.pedir({ text: 'x' }))).items[0].approved).not.toBeNull();
  });

  it('ejecutar programa con el servicio de recordatorios (que repite sus reglas) y deja auditoría', async () => {
    const { service, as, scheduleText, audit } = setup(programar());
    const r = await as(() => service.ejecutar({ action: { type: 'SCHEDULE_MESSAGE', conversationId: 'c1', body: 'Hola', runAt: new Date(Date.now() + 3_600_000).toISOString() } }));
    expect(r).toMatchObject({ ok: true, changed: 1 });
    expect(scheduleText).toHaveBeenCalledWith('c1', expect.objectContaining({ body: 'Hola' }));
    expect(audit.log).toHaveBeenCalledWith('redzy.action.executed', 'Redzy', undefined, expect.objectContaining({ type: 'SCHEDULE_MESSAGE', approvedBy: 'u1' }));
  });

  it('el observador no ejecuta nada', async () => {
    const { service, as, scheduleText } = setup(programar(), { role: 'VIEWER' });
    await expect(as(() => service.ejecutar({ action: { type: 'SCHEDULE_MESSAGE', conversationId: 'c1', body: 'Hola', runAt: manana } }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(scheduleText).not.toHaveBeenCalled();
  });

  it('sugerir plantilla: solo plantillas aprobadas, muestra el texto y no ejecuta nada', async () => {
    const ok = setup({ message: 'Te sugiero una.', needsClarification: false, actions: [{ type: 'SUGGEST_TEMPLATE', templateName: 'Bienvenida', contactSearch: 'ana' }] }, { ventanaAbre: false });
    const { items } = await ok.as(() => ok.service.pedir({ text: 'x' }));
    expect(items[0]).toMatchObject({ type: 'SUGGEST_TEMPLATE', approved: null, blocked: null });
    expect(items[0].examples[0]).toContain('gracias por escribirnos');
    expect(items[0].warnings.join(' ')).toContain('cerrada');
    const no = setup({ message: 'x', needsClarification: false, actions: [{ type: 'SUGGEST_TEMPLATE', templateName: 'borrador' }] });
    expect((await no.as(() => no.service.pedir({ text: 'x' }))).items[0].blocked).toContain('No encontré una plantilla aprobada');
  });

  it('el prompt lista las plantillas aprobadas, no las pendientes', async () => {
    const { service, run, as } = setup(programar());
    await as(() => service.pedir({ text: 'x' }));
    const sistema = String(run.mock.calls[0][1].system);
    expect(sistema).toContain('Plantillas: bienvenida');
    expect(sistema).not.toContain('borrador');
  });
});

describe('IA de prueba en formato de Redzy', () => {
  const sistema = construirSistema({ ahora: new Date(), etiquetas: ['Interesados', 'Clientes', 'Pregunta precio'], etapas: ['Nuevo', 'Interesado'], plantillas: ['bienvenida', 'seguimiento'] });
  it('entiende las frases de la ficha y pregunta cuando no entiende', () => {
    expect(proponerComoRedzy(sistema, 'Etiqueta como interesados a los que preguntaron por precio esta semana').actions[0]).toMatchObject({ type: 'TAG_CONTACTS', tagName: 'Interesados', fromTagName: 'Pregunta precio', withinDays: 7 });
    expect(proponerComoRedzy(sistema, 'Mueve de Nuevo a Interesado').actions[0]).toMatchObject({ type: 'MOVE_STAGE', fromStage: 'Nuevo', toStage: 'Interesado' });
    expect(proponerComoRedzy(sistema, 'Resúmeme el día').actions[0]).toEqual({ type: 'DAY_SUMMARY' });
    expect(proponerComoRedzy(sistema, 'Programa un mensaje para Ana: «Hola Ana»').actions[0]).toMatchObject({ type: 'SCHEDULE_MESSAGE', contactSearch: 'Ana', body: 'Hola Ana' });
    expect(proponerComoRedzy(sistema, 'Programa un mensaje').needsClarification).toBe(true);
    expect(proponerComoRedzy(sistema, '¿Qué plantilla uso para Luis?').actions[0]).toMatchObject({ type: 'SUGGEST_TEMPLATE', templateName: 'bienvenida', contactSearch: 'Luis' });
    expect(proponerComoRedzy(sistema, 'blablá').needsClarification).toBe(true);
  });
});
