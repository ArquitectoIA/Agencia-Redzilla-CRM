import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { AiBudgetExceededError, AiCuentaBloqueadaError, AiDailyCapExceededError, AiGatewayService, AiUnavailableError } from '../ai/ai-gateway.service.js';
import { ContactsBulkService } from '../contacts/contacts-bulk.service.js';
import { toPersonFilter } from '../contacts/contacts-filter.js';
import { InboxService } from '../inbox/inbox.service.js';
import { SEND_BLOCK_MESSAGES, type SendBlock } from '../inbox/send-state.js';
import { TemplatesService } from '../inbox/templates.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { MARGEN_DE_VENTANA_MS, RemindersService } from '../reminders/reminders.service.js';
import { TagsService } from '../tags/tags.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import { construirSistema } from './redzy.prompts.js';
import { MAX_PARA_DESHACER, RedzyRegistroService, type DatosParaDeshacer } from './redzy-registro.service.js';
import { propuestaSchema, ROLES_POR_ACCION, type AccionAprobada, type EjecutarInput, type PedirInput, type PlanRedzy, type PropuestaAccion, type VistaPreviaItem } from './redzy.schemas.js';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
const nombreDe = (p: { name?: string | null; firstName?: string | null; lastName?: string | null }) => p.name || [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Sin nombre';
const MAX_EJEMPLOS = 2;

const vacio = (type: PropuestaAccion['type'], title: string): VistaPreviaItem => ({ type, title, count: null, examples: [], warnings: [], approved: null, href: null, blocked: null });

/**
 * Redzy, la asistente (D1). La IA solo PROPONE una lista cerrada de acciones; este servicio las resuelve contra los datos de la
 * cuenta, arma la vista previa y, tras el «sí» de la persona, las ejecuta con ESTA persona como actora: mismos roles que las rutas y
 * mismos servicios (que ya filtran por cuenta y auditan). Redzy no crea funciones nuevas ni da permisos que la persona no tiene.
 */
@Injectable()
export class RedzyService {
  constructor(
    private readonly gateway: AiGatewayService,
    private readonly tags: TagsService,
    private readonly identity: IdentityService,
    private readonly bulk: ContactsBulkService,
    private readonly pipeline: PipelineService,
    private readonly tasks: TasksService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
    private readonly reminders: RemindersService,
    private readonly templates: TemplatesService,
    private readonly registro: RedzyRegistroService,
  ) {}

  /** Entiende la frase y devuelve qué haría, sin tocar nada. */
  async pedir(input: PedirInput): Promise<PlanRedzy> {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede pedirle tareas a Redzy');
    const [etiquetas, embudos, plantillas] = await Promise.all([this.tags.list(), this.pipeline.pipelines(), this.templates.list()]);
    const etapas = embudos.flatMap((p) => p.stages.map((s) => ({ ...s, pipelineId: p.id })));
    let propuesta;
    try {
      const r = await this.gateway.run(
        { accountId: scope.accountId, task: 'SUMMARIZE' },
        { system: construirSistema({ ahora: new Date(), etiquetas: etiquetas.map((t) => t.name), etapas: [...new Set(etapas.map((s) => s.name))], plantillas: [...new Set(plantillas.filter((p) => p.status === 'APPROVED').map((p) => p.name))] }), messages: [{ role: 'user', content: input.text }], schema: propuestaSchema, maxTokens: 700 },
      );
      propuesta = r.data ?? propuestaSchema.parse(JSON.parse(r.text));
    } catch (err) {
      if (err instanceof AiDailyCapExceededError) throw new ServiceUnavailableException('No se pudo atender la tarea: Redzy agotó su tope de hoy. Conecta tu propia IA o vuelve mañana.');
      if (err instanceof AiBudgetExceededError) throw new ServiceUnavailableException('No se pudo atender la tarea: se alcanzó el tope mensual de gasto en IA.');
      if (err instanceof AiCuentaBloqueadaError) throw new ServiceUnavailableException(err.message);
      if (err instanceof AiUnavailableError) throw new ServiceUnavailableException('Redzy no está disponible');
      throw new BadRequestException('Redzy no entendió la respuesta de la IA. Intenta decirlo de otra forma.');
    }
    if (propuesta.needsClarification || !propuesta.actions.length) {
      return { message: propuesta.message || 'No entendí bien. ¿Me lo dices de otra forma?', needsClarification: true, items: [] };
    }
    const items: VistaPreviaItem[] = [];
    for (const a of propuesta.actions) items.push(await this.resolver(a, etiquetas, etapas, plantillas));
    return { message: propuesta.message, needsClarification: false, items };
  }

  private async resolver(a: PropuestaAccion, etiquetas: { id: string; name: string }[], etapas: { id: string; name: string; kind: string; pipelineId: string }[], plantillas: { name: string; body: string; status: string }[]): Promise<VistaPreviaItem> {
    const { role } = TenantContext.current();
    const permitido = ROLES_POR_ACCION[a.type] ?? [];
    const base = vacio(a.type, TITULOS[a.type]);
    // Lo que esta persona no puede hacer a mano, Redzy tampoco.
    if (!permitido.includes(role)) return { ...base, blocked: 'Tu rol no puede hacer esto. Pídeselo a quien administra la cuenta.' };

    if (a.type === 'TAG_CONTACTS') {
      const tag = etiquetas.find((t) => norm(t.name) === norm(a.tagName));
      if (!tag) return { ...base, blocked: `No existe la etiqueta «${a.tagName}». Créala primero en Etiquetas.` };
      const origen = a.fromTagName ? etiquetas.find((t) => norm(t.name) === norm(a.fromTagName!)) : undefined;
      if (a.fromTagName && !origen) return { ...base, blocked: `No existe la etiqueta «${a.fromTagName}» para elegir a quiénes. Dime con qué etiqueta los reconozco.` };
      const from = a.withinDays ? new Date(Date.now() - a.withinDays * 86_400_000).toISOString() : undefined;
      const filter = { tagIds: origen ? [origen.id] : undefined, search: a.search, statuses: a.statuses, from };
      const sinFiltro = !origen && !a.search && !a.statuses?.length && !from;
      const r = await this.identity.list({ ...toPersonFilter({ ...filter, dateField: from ? 'lastMessage' : undefined }), take: MAX_EJEMPLOS });
      const total = r.total ?? r.items.length;
      if (!total) return { ...base, title: `Etiquetar «${tag.name}»`, blocked: 'No encontré contactos con eso.' };
      return { ...base, title: `Etiquetar con «${tag.name}»`, count: total, examples: r.items.map(nombreDe), warnings: [...(sinFiltro ? ['No pusiste ningún filtro: son todos tus contactos.'] : []), ...(total > 5000 ? ['Son demasiados: afina la frase o hazlo por partes.'] : [])], approved: total > 5000 ? null : { type: 'TAG_CONTACTS', tagId: tag.id, filter } };
    }

    if (a.type === 'MOVE_STAGE') {
      const origen = etapas.filter((s) => norm(s.name) === norm(a.fromStage));
      const par = origen.map((f) => ({ f, t: etapas.find((s) => s.pipelineId === f.pipelineId && norm(s.name) === norm(a.toStage)) })).find((x) => x.t);
      if (!par?.t) return { ...base, blocked: `No encontré las etapas «${a.fromStage}» y «${a.toStage}» en un mismo embudo.` };
      if (par.t.kind !== 'OPEN') return { ...base, blocked: 'Para cerrar como ganadas o perdidas se mueven una por una (piden valor o motivo).' };
      const ops = await this.pipeline.list({ pipelineId: par.f.pipelineId, status: 'open' });
      const enEtapa = (ops as { stageId: string; title?: string; person?: { name?: string | null } }[]).filter((o) => o.stageId === par.f.id);
      if (!enEtapa.length) return { ...base, title: `Mover de «${par.f.name}» a «${par.t.name}»`, blocked: `No hay nadie en «${par.f.name}».` };
      return { ...base, title: `Mover de «${par.f.name}» a «${par.t.name}»`, count: enEtapa.length, examples: enEtapa.slice(0, MAX_EJEMPLOS).map((o) => o.title ?? o.person?.name ?? 'Oportunidad'), warnings: enEtapa.length > MAX_PARA_DESHACER ? [`Son más de ${MAX_PARA_DESHACER}: se mueven, pero esta acción no se podrá deshacer.`] : [], approved: { type: 'MOVE_STAGE', fromStageId: par.f.id, toStageId: par.t.id } };
    }

    if (a.type === 'CREATE_FOLLOWUP') {
      if (new Date(a.dueAt).getTime() < Date.now() - 60_000) return { ...base, blocked: 'Esa fecha ya pasó. ¿Para cuándo lo quieres?' };
      let personId: string | undefined;
      const examples: string[] = [`«${a.title}» · ${new Date(a.dueAt).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}`];
      if (a.contactSearch) {
        const r = await this.identity.list({ search: a.contactSearch, take: 3 });
        if (!r.items.length) return { ...base, blocked: `No encontré a «${a.contactSearch}».` };
        if (r.items.length > 1) return { ...base, blocked: `Hay varios contactos que coinciden con «${a.contactSearch}»: dime el nombre completo.` };
        personId = r.items[0].id;
        examples.push(`Contacto: ${nombreDe(r.items[0])}`);
      }
      return { ...base, count: 1, examples, approved: { type: 'CREATE_FOLLOWUP', title: a.title, dueAt: a.dueAt, personId } };
    }

    if (a.type === 'DAY_SUMMARY') {
      const [c, nuevos] = await Promise.all([this.tasks.counts(), this.identity.list({ statuses: ['NEW'], take: 1 })]);
      return { ...base, examples: [`${c.overdue} seguimientos vencidos`, `${c.today} seguimientos para hoy`, `${nuevos.total ?? 0} contactos nuevos`] };
    }

    if (a.type === 'SCHEDULE_MESSAGE') return this.resolverMensaje(base, a);

    if (a.type === 'SUGGEST_TEMPLATE') {
      const p = plantillas.find((t) => t.status === 'APPROVED' && norm(t.name) === norm(a.templateName));
      if (!p) return { ...base, blocked: `No encontré una plantilla aprobada llamada «${a.templateName}».` };
      const warnings = ['Redzy solo la sugiere: tú la envías desde el chat.'];
      if (a.contactSearch) {
        const c = await this.buscarChat(a.contactSearch);
        if (typeof c !== 'string') {
          const g = await this.inbox.get(c.id);
          warnings.push(g.window.applies && !g.window.isOpen ? 'Su ventana de 24 h está cerrada: con una plantilla sí le puedes escribir.' : 'Su ventana de 24 h está abierta: también le puedes escribir texto libre.');
        }
      }
      return { ...base, title: `Plantilla sugerida: «${p.name}»`, examples: [p.body.length > 160 ? `${p.body.slice(0, 160)}…` : p.body], warnings };
    }

    if (a.type === 'OPEN_BROADCAST') {
      const tag = a.tagName ? etiquetas.find((t) => norm(t.name) === norm(a.tagName!)) : undefined;
      const query = new URLSearchParams({ ...(a.name ? { nombre: a.name } : {}), ...(tag ? { etiqueta: tag.id } : {}) }).toString();
      const examples = [...(a.name ? [`Nombre: ${a.name}`] : []), ...(tag ? [`Audiencia: etiqueta «${tag.name}»`] : [])];
      const warnings = ['Redzy solo deja la difusión lista: tú eliges la plantilla, la revisas y la envías o la programas.', ...(a.tagName && !tag ? [`No existe la etiqueta «${a.tagName}»: la audiencia la eliges tú.`] : [])];
      return { ...base, href: `/difusiones/nueva${query ? `?${query}` : ''}`, examples, warnings };
    }
    return { ...base, href: `/automatizaciones/nueva${a.name ? `?nombre=${encodeURIComponent(a.name)}` : ''}`, examples: a.name ? [`Nombre: ${a.name}`] : [], warnings: ['Redzy abre el constructor con el nombre; los pasos del flujo los armas tú.'] };
  }

  /** Un solo chat con esa persona, o el motivo (en palabras de la persona) por el que no se puede elegir. */
  private async buscarChat(busqueda: string): Promise<{ id: string; nombre: string } | string> {
    const r = await this.inbox.list({ search: busqueda });
    if (!r.items.length) return `No encontré a «${busqueda}».`;
    if (r.items.length > 1) return `Hay varios chats que coinciden con «${busqueda}»: dime el nombre completo.`;
    const c = r.items[0] as { id: string; person?: { name?: string | null } };
    return { id: c.id, nombre: c.person?.name || busqueda };
  }

  /** Programar un texto: mismas reglas que el botón del chat (ventana de 24 h, uno solo por chat, solo con una hora futura). */
  private async resolverMensaje(base: VistaPreviaItem, a: Extract<PropuestaAccion, { type: 'SCHEDULE_MESSAGE' }>): Promise<VistaPreviaItem> {
    const hora = new Date(a.sendAt);
    if (hora.getTime() <= Date.now()) return { ...base, blocked: 'Esa hora ya pasó. ¿Para cuándo lo quieres?' };
    const c = await this.buscarChat(a.contactSearch);
    if (typeof c === 'string') return { ...base, blocked: c };
    const chat = await this.inbox.get(c.id);
    if (!chat.send.canSend) return { ...base, blocked: SEND_BLOCK_MESSAGES[chat.send.reason as SendBlock] };
    if (chat.window.applies) {
      if (!chat.window.isOpen || !chat.window.expiresAt) return { ...base, blocked: 'La ventana de 24 h de este chat cerró: no se puede programar texto libre. Usa una plantilla.' };
      if (hora.getTime() > chat.window.expiresAt.getTime() - MARGEN_DE_VENTANA_MS) return { ...base, blocked: 'Esa hora cae después de que cierra la ventana de 24 h de este chat. Elige una hora más cerca.' };
    }
    const pendiente = await this.reminders.activeText(c.id);
    const siguiente = await this.tasks.nextActionFor(c.id);
    const cuando = hora.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
    return {
      ...base,
      title: `Programar un mensaje para ${c.nombre}`,
      count: 1,
      examples: [`«${a.body}»`, `Sale: ${cuando}`],
      warnings: [
        ...(pendiente ? ['Este chat ya tenía un mensaje programado: este lo reemplaza.'] : []),
        ...(siguiente ? ['Este chat tenía una «siguiente acción»: se descarta al programar el mensaje.'] : []),
        'Si llega la hora antes de que toques «Deshacer», el mensaje sale y ya no se puede recoger.',
      ],
      approved: { type: 'SCHEDULE_MESSAGE', conversationId: c.id, body: a.body, runAt: a.sendAt },
    };
  }

  /** Ejecuta lo que la persona aprobó con «Sí, hazlo». Solo la lista cerrada, con sus permisos. Queda anotado (D2) y, si se puede, con lo necesario para deshacerlo. */
  async ejecutar(input: EjecutarInput): Promise<{ ok: true; changed: number; message: string; title: string; actionId: string; reversible: boolean; undoUntil: Date }> {
    const scope = TenantContext.current();
    const accion: AccionAprobada = input.action;
    if (!(ROLES_POR_ACCION[accion.type] ?? []).includes(scope.role)) throw new ForbiddenException('Tu rol no puede hacer esto');
    let changed = 0;
    let message = '';
    let title = '';
    let undo: DatosParaDeshacer | undefined;
    if (accion.type === 'TAG_CONTACTS') {
      const desde = new Date().toISOString();
      const r = await this.bulk.run({ filter: { ...accion.filter, dateField: accion.filter.from ? 'lastMessage' : undefined }, action: { type: 'addTag', tagId: accion.tagId } });
      changed = r.changed;
      message = `Listo: etiqueté a ${r.changed} contactos (${r.matched - r.changed} ya la tenían).`;
      const etiqueta = await this.tags.list().then((l) => l.find((t) => t.id === accion.tagId)?.name, () => undefined);
      title = etiqueta ? `Etiquetó con «${etiqueta}»` : 'Etiquetó contactos';
      if (r.addedIds?.length && r.addedIds.length <= MAX_PARA_DESHACER) undo = { type: 'TAG_CONTACTS', tagId: accion.tagId, personIds: r.addedIds, since: desde };
    } else if (accion.type === 'MOVE_STAGE') {
      const r = await this.pipeline.moveAllFromStage(accion.fromStageId, accion.toStageId, undefined, true);
      changed = r.moved;
      message = `Listo: moví ${r.moved} oportunidades.`;
      const etapas = await this.pipeline.pipelines().then((ps) => ps.flatMap((p) => p.stages), () => []);
      const nombre = (id: string) => etapas.find((e) => e.id === id)?.name;
      title = nombre(accion.fromStageId) && nombre(accion.toStageId) ? `Movió de «${nombre(accion.fromStageId)}» a «${nombre(accion.toStageId)}»` : 'Movió de etapa';
      if (r.previous?.length && r.stamp && r.previous.length <= MAX_PARA_DESHACER) undo = { type: 'MOVE_STAGE', fromStageId: accion.fromStageId, toStageId: accion.toStageId, stamp: r.stamp, previous: r.previous };
    } else if (accion.type === 'SCHEDULE_MESSAGE') {
      // Antes de programar se anota qué va a reemplazar: el mensaje que ya había y la «siguiente acción» del chat.
      const anterior = await this.reminders.activeText(accion.conversationId);
      const siguiente = await this.tasks.nextActionFor(accion.conversationId);
      const nuevo = await this.reminders.scheduleText(accion.conversationId, { body: accion.body, runAt: new Date(accion.runAt) });
      changed = 1;
      message = 'Listo: dejé el mensaje programado.';
      const chat = await this.inbox.get(accion.conversationId).catch(() => null);
      const quien = (chat as { person?: { name?: string | null } } | null)?.person?.name;
      title = quien ? `Programó un mensaje para ${quien}` : 'Programó un mensaje';
      undo = { type: 'SCHEDULE_MESSAGE', conversationId: accion.conversationId, reminderId: nuevo.id, replacedId: anterior?.status === 'PENDING' ? anterior.id : undefined, nextActionId: siguiente?.id };
    } else {
      const tarea = await this.tasks.create({ title: accion.title, dueAt: accion.dueAt, personId: accion.personId, assigneeId: scope.userId, kind: 'SEGUIMIENTO' });
      changed = 1;
      message = 'Listo: creé el seguimiento.';
      title = `Creó el seguimiento «${accion.title}»`;
      undo = { type: 'CREATE_FOLLOWUP', taskId: tarea.id };
    }
    const nota = await this.registro.anotar({ type: accion.type, title, affected: changed, undo });
    return { ok: true, changed, message, title, ...nota };
  }
}

const TITULOS: Record<PropuestaAccion['type'], string> = {
  TAG_CONTACTS: 'Etiquetar contactos',
  MOVE_STAGE: 'Mover de etapa',
  CREATE_FOLLOWUP: 'Crear un seguimiento',
  DAY_SUMMARY: 'Resumen del día',
  OPEN_BROADCAST: 'Preparar una difusión',
  OPEN_FLOW: 'Armar un flujo',
  SCHEDULE_MESSAGE: 'Programar un mensaje',
  SUGGEST_TEMPLATE: 'Sugerir una plantilla',
};
