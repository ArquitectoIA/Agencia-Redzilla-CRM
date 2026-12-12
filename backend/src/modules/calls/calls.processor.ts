import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { CallsService } from './calls.service.js';
import { CALLS_QUEUE, type CallJob } from './calls.types.js';

/**
 * Atiende en cola los avisos de llamada de Meta y el cierre por falta de respuesta. El webhook responde 200 de inmediato.
 * La cola no garantiza el orden entre avisos de una misma llamada: por eso un «terminó» que llega antes que su «entró»
 * falla a propósito para reintentarse (con espera creciente) hasta que la llamada exista.
 */
@Processor(CALLS_QUEUE, { concurrency: 4 })
export class CallsProcessor extends WorkerHost {
  private readonly logger = new Logger(CallsProcessor.name);

  constructor(private readonly calls: CallsService) {
    super();
  }

  async process(job: Job<CallJob>) {
    const data = job.data;
    if ('vence' in data) return this.calls.vence(data.vence.accountId, data.vence.callId, data.vence.fase);
    const event = data.event;
    const ultimoIntento = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (event.tipo === 'connect') {
      // La oferta de audio (SDP) y el teléfono no se quedan en Redis: se borran al atender el aviso, o en el último intento.
      // Si va a haber otro intento NO se borran: el reintento los necesita.
      const borrar = () => job.updateData({ event: { ...event, sdpOffer: '', from: { ...event.from, identifiers: [], name: undefined, username: undefined } } }).catch(() => undefined);
      try {
        const call = await this.calls.registrarEntrante(event, { reintento: job.attemptsMade > 0 });
        if (call) this.logger.debug(`Llamada ${call.id} (${call.status}) en la conversación ${call.conversationId}`);
      } catch (e) {
        if (ultimoIntento) await borrar();
        throw e;
      }
      await borrar();
      return;
    }
    const conocida = await this.calls.cerrarPorAviso(event);
    if (!conocida && !ultimoIntento) throw new Error('La llamada todavía no se conoce: puede que su aviso de entrada no haya llegado. Se reintenta.');
  }
}
