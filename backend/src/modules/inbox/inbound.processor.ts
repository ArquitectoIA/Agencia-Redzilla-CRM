import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { IdentityService } from '../identity/identity.service.js';
import type { InboundMessage, MessageStatusUpdate } from '../channels/channel-adapter.js';
import { InboxService } from './inbox.service.js';
import { INBOUND_QUEUE } from './inbox.types.js';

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
  ) {
    super();
  }

  async process(job: Job<InboundJob>) {
    if (job.data.kind === 'status') {
      const s = job.data.status;
      await this.inbox.updateStatusByExternalId(s.accountId, s.externalMessageId, s.status, s.error, s.errorCode);
      return;
    }
    const msg = job.data.message;
    const { personId, created } = await this.identity.resolvePerson(msg.accountId, msg.from.identifiers, { name: msg.from.name });
    const result = await this.inbox.ingestInbound(msg, personId, { isNewContact: created });
    if (result) this.logger.debug(`Mensaje ${result.message.id} en conversación ${result.conversation.id}`);
  }
}
