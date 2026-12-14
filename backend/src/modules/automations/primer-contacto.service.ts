import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from '../inbox/inbox.service.js';
import { SEND_BLOCK_MESSAGES, type SendBlock } from '../inbox/send-state.js';
import { AutomationsEngine } from './automations.engine.js';
import type { AutomationGraph } from './automation.types.js';
import { plantillasDeArranque } from './primer-contacto.js';

/** Un flujo recién lanzado en el chat no se vuelve a lanzar: la persona recibiría la plantilla dos veces. */
const REPETIDO_MS = 60_000;

/**
 * Iniciar con un flujo, al momento, una conversación en la que la persona aún no ha escrito (C3). Solo se ofrecen los
 * flujos activos cuyo primer mensaje es una plantilla que puede salir sola por el canal de ese chat.
 */
@Injectable()
export class PrimerContactoService {
  private readonly enCurso = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly engine: AutomationsEngine,
  ) {}

  async flows(conversationId: string) {
    const { accountId } = TenantContext.current();
    // `get` da 404 si el chat es de otra cuenta o quien pregunta no lo puede ver.
    const conversation = await this.inbox.get(conversationId);
    const templates = await this.inbox.sendableTemplates(conversationId);
    const tieneNombre = Boolean(conversation.person.name?.trim());
    const flujos = await this.prisma.automation.findMany({ where: { accountId, isActive: true }, select: { id: true, name: true, graph: true }, orderBy: { name: 'asc' } });
    return flujos
      .filter((f) =>
        plantillasDeArranque(f.graph as AutomationGraph)?.every((p) => {
          // Sin idioma en el paso, el envío solo acepta una plantilla que exista en un único idioma.
          const [t, ...otras] = templates.filter((x) => x.name === p.name && (!p.language || x.language === p.language));
          // Las mismas condiciones del envío de sistema: sin archivo que elegir y, como mucho, el nombre por completar.
          return t && !otras.length && !t.structure.needsMedia && t.structure.slots.length <= (tieneNombre ? 1 : 0);
        }),
      )
      .map(({ id, name }) => ({ id, name }));
  }

  async run(conversationId: string, flowId: string) {
    const { accountId } = TenantContext.current();
    const { window, send } = await this.inbox.get(conversationId);
    if (!window.applies || window.isOpen || window.expiresAt) {
      throw new UnprocessableEntityException('Esta persona ya te escribió en este chat: programa el flujo desde «Programar»');
    }
    if (!send.canSend) throw new UnprocessableEntityException(SEND_BLOCK_MESSAGES[send.reason as SendBlock]);
    const flow = (await this.flows(conversationId)).find((f) => f.id === flowId);
    if (!flow) throw new UnprocessableEntityException('Ese flujo no se puede usar para escribir primero en este chat');

    const clave = `${conversationId}:${flow.id}`;
    const repetido = 'Ese flujo se acaba de iniciar en este chat';
    if (this.enCurso.has(clave)) throw new ConflictException(repetido);
    this.enCurso.add(clave);
    try {
      // Cuenta lo que de verdad envió (o sigue corriendo), aunque después haya fallado; un intento sin envío se puede repetir.
      const recientes = await this.prisma.automationRun.findMany({
        where: { accountId, conversationId, automationId: flow.id, createdAt: { gt: new Date(Date.now() - REPETIDO_MS) } },
        select: { status: true, log: true },
      });
      const yaSalio = recientes.some((r) => r.status === 'RUNNING' || ((r.log as { result: string }[] | null) ?? []).some((l) => l.result === 'plantilla enviada'));
      if (yaSalio) throw new ConflictException(repetido);
      const res = await this.engine.runFirstContact(accountId, flow.id, conversationId);
      if (!res.ok) throw new UnprocessableEntityException(res.reason);
      await this.inbox.addSystemNote(accountId, conversationId, `⚡ Flujo iniciado: ${flow.name}`);
      if (res.aviso) await this.inbox.addSystemNote(accountId, conversationId, `⚠️ La plantilla salió, pero el flujo no terminó. ${res.aviso}`);
      return { ok: true };
    } finally {
      this.enCurso.delete(clave);
    }
  }
}
