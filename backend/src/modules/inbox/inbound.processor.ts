import { Logger, Optional } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { IdentityService } from '../identity/identity.service.js';
import { sourceOfInbound } from '../identity/person-source.js';
import type { InboundMessage, MessageStatusUpdate } from '../channels/channel-adapter.js';
import { ChannelsService } from '../channels/channels.service.js';
import { InboxService } from './inbox.service.js';
import { INBOUND_QUEUE, StatusBeforeMessageError } from './inbox.types.js';

export type InboundJob = { kind: 'message'; message: InboundMessage } | { kind: 'status'; status: MessageStatusUpdate };

/**
 * Procesa en cola cada mensaje entrante: resuelve la identidad (person_id) y lo
 * guarda en la bandeja. El webhook responde 200 de inmediato (Meta exige rapidez).
 */
@Processor(INBOUND_QUEUE, { concurrency: 8 })
export class InboundProcessor extends WorkerHost {
  private readonly logger = new Logger(InboundProcessor.name);

  constructor(
    private readonly identity: IdentityService,
    private readonly inbox: InboxService,
    @Optional() private readonly channels?: ChannelsService,
  ) {
    super();
  }

  async process(job: Job<InboundJob>) {
    if (job.data.kind === 'status') {
      const s = job.data.status;
      try {
        await this.inbox.updateStatusByExternalId(s.accountId, s.externalMessageId, s.status, s.error, s.errorCode);
      } catch (e) {
        // El estado llegó antes que el guardado del mensaje: se reintenta con la espera de la cola; al último intento se descarta.
        if (!(e instanceof StatusBeforeMessageError)) throw e;
        const intentos = job.opts?.attempts ?? 1;
        if (job.attemptsMade + 1 < intentos) throw e;
        this.logger.debug(`Estado ${s.status} descartado: el mensaje nunca apareció (${s.externalMessageId})`);
      }
      return;
    }
    const msg = job.data.message;
    // B3 · El «hola» de «Probar mi número» solo confirma que el número recibe: no crea contacto, chat ni venta y no despierta a la IA ni a los flujos.
    if (await this.channels?.confirmarMensajeDePrueba(msg)) return;
    const { personId, created } = await this.identity.resolvePerson(msg.accountId, msg.from.identifiers, { name: msg.from.name, source: sourceOfInbound(msg.from.identifiers, msg.referral) });
    if (msg.from.username) {
      // Solo se muestra: si no se pudo anotar, el mensaje entra igual.
      await this.identity.recordUsername(msg.accountId, personId, msg.from.username).catch((e: unknown) => this.logger.warn(`No se pudo anotar el usuario de WhatsApp (${e instanceof Error ? e.name : 'error'})`));
    }
    const result = await this.inbox.ingestInbound(msg, personId, { isNewContact: created });
    if (result) this.logger.debug(`Mensaje ${result.message.id} en conversación ${result.conversation.id}`);
  }
}
