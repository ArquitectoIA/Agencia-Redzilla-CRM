import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { CallsService } from './calls.service.js';
import { CALLS_QUEUE, type CallJob } from './calls.types.js';

/** Atiende en cola los avisos de llamada de Meta y el cierre por falta de respuesta. El webhook responde 200 de inmediato. */
@Processor(CALLS_QUEUE, { concurrency: 4 })
export class CallsProcessor extends WorkerHost {
  private readonly logger = new Logger(CallsProcessor.name);

  constructor(private readonly calls: CallsService) {
    super();
  }

  async process(job: Job<CallJob>) {
    const data = job.data;
    if ('vence' in data) return this.calls.vence(data.vence.accountId, data.vence.callId);
    if (data.event.tipo === 'connect') {
      const call = await this.calls.registrarEntrante(data.event);
      if (call) this.logger.debug(`Llamada ${call.id} (${call.status}) en la conversación ${call.conversationId}`);
      return;
    }
    return this.calls.cerrarPorAviso(data.event);
  }
}
