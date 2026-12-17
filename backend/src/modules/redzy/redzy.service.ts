import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { AiBudgetExceededError, AiCuentaBloqueadaError, AiDailyCapExceededError, AiGatewayService, AiUnavailableError } from '../ai/ai-gateway.service.js';
import { ContactsBulkService } from '../contacts/contacts-bulk.service.js';
import { toPersonFilter } from '../contacts/contacts-filter.js';
import { IdentityService } from '../identity/identity.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { TagsService } from '../tags/tags.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import { construirSistema } from './redzy.prompts.js';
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
  ) {}

  /** Entiende la frase y devuelve qué haría, sin tocar nada. */
  async pedir(input: PedirInput): Promise<PlanRedzy> {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede pedirle tareas a Redzy');
    const [etiquetas, embudos] = await Promise.all([this.tags.list(), this.pipeline.pipelines()]);
    const etapas = embudos.flatMap((p) => p.stages.map((s) => ({ ...s, pipelineId: p.id })));
    let propuesta;
    try {
      const r = await this.gateway.run(
        { accountId: scope.accountId, task: 'SUMMARIZE' },
        { system: construirSistema({ ahora: new Date(), etiquetas: etiquetas.map((t) => t.name), etapas: [...new Set(etapas.map((s) => s.name))] }), messages: [{ role: 'user', content: input.text }], schema: propuestaSchema, maxTokens: 700 },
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
    for (const a of propuesta.actions) items.push(await this.resolver(a, etiquetas, etapas));
    return { message: propuesta.message, needsClarification: false, items };
  }

  private async resolver(a: PropuestaAccion, etiquetas: { id: string; name: string }[], etapas: { id: string; name: string; kind: string; pipelineId: string }[]): Promise<VistaPreviaItem> {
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
      return { ...base, title: `Mover de «${par.f.name}» a «${par.t.name}»`, count: enEtapa.length, examples: enEtapa.slice(0, MAX_EJEMPLOS).map((o) => o.title ?? o.person?.name ?? 'Oportunidad'), approved: { type: 'MOVE_STAGE', fromStageId: par.f.id, toStageId: par.t.id } };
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

    if (a.type === 'OPEN_BROADCAST') {
      const tag = a.tagName ? etiquetas.find((t) => norm(t.name) === norm(a.tagName!)) : undefined;
      const query = new URLSearchParams({ ...(a.name ? { nombre: a.name } : {}), ...(tag ? { etiqueta: tag.id } : {}) }).toString();
      const examples = [...(a.name ? [`Nombre: ${a.name}`] : []), ...(tag ? [`Audiencia: etiqueta «${tag.name}»`] : [])];
      const warnings = ['Redzy solo deja la difusión lista: tú eliges la plantilla, la revisas y la envías o la programas.', ...(a.tagName && !tag ? [`No existe la etiqueta «${a.tagName}»: la audiencia la eliges tú.`] : [])];
      return { ...base, href: `/difusiones/nueva${query ? `?${query}` : ''}`, examples, warnings };
    }
    return { ...base, href: `/automatizaciones/nueva${a.name ? `?nombre=${encodeURIComponent(a.name)}` : ''}`, examples: a.name ? [`Nombre: ${a.name}`] : [], warnings: ['Redzy abre el constructor con el nombre; los pasos del flujo los armas tú.'] };
  }

  /** Ejecuta lo que la persona aprobó con «Sí, hazlo». Solo la lista cerrada, con sus permisos. */
  async ejecutar(input: EjecutarInput): Promise<{ ok: true; changed: number; message: string }> {
    const scope = TenantContext.current();
    const accion: AccionAprobada = input.action;
    if (!(ROLES_POR_ACCION[accion.type] ?? []).includes(scope.role)) throw new ForbiddenException('Tu rol no puede hacer esto');
    let changed = 0;
    let message = '';
    if (accion.type === 'TAG_CONTACTS') {
      const r = await this.bulk.run({ filter: { ...accion.filter, dateField: accion.filter.from ? 'lastMessage' : undefined }, action: { type: 'addTag', tagId: accion.tagId } });
      changed = r.changed;
      message = `Listo: etiqueté a ${r.changed} contactos (${r.matched - r.changed} ya la tenían).`;
    } else if (accion.type === 'MOVE_STAGE') {
      const r = await this.pipeline.moveAllFromStage(accion.fromStageId, accion.toStageId);
      changed = r.moved;
      message = `Listo: moví ${r.moved} oportunidades.`;
    } else {
      await this.tasks.create({ title: accion.title, dueAt: accion.dueAt, personId: accion.personId, assigneeId: scope.userId, kind: 'SEGUIMIENTO' });
      changed = 1;
      message = 'Listo: creé el seguimiento.';
    }
    await this.audit.log('redzy.action.executed', 'Redzy', undefined, { type: accion.type, changed, approvedBy: scope.userId });
    return { ok: true, changed, message };
  }
}

const TITULOS: Record<PropuestaAccion['type'], string> = {
  TAG_CONTACTS: 'Etiquetar contactos',
  MOVE_STAGE: 'Mover de etapa',
  CREATE_FOLLOWUP: 'Crear un seguimiento',
  DAY_SUMMARY: 'Resumen del día',
  OPEN_BROADCAST: 'Preparar una difusión',
  OPEN_FLOW: 'Armar un flujo',
};
