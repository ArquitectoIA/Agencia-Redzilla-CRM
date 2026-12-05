import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { z } from 'zod';
import { BROADCASTS_QUEUE, JOBS_CONCURRENCY } from './engine.constants.js';
import { BroadcastEngineService, type BroadcastJob } from './engine.service.js';

const jobSchema = z.object({ broadcastId: z.string().trim().min(1), accountId: z.string().trim().min(1) });

/** Trabajador de la cola `broadcasts`: aparte del de `inbound-messages`, así las difusiones no frenan al chat (M31). */
@Processor(BROADCASTS_QUEUE, { concurrency: JOBS_CONCURRENCY })
export class BroadcastEngineProcessor extends WorkerHost {
  constructor(private readonly engine: BroadcastEngineService) {
    super();
  }

  async process(job: Job<BroadcastJob>) {
    // Un trabajo que no trae los dos identificadores no se puede atribuir a ninguna cuenta: se descarta sin tocar la base.
    const data = jobSchema.safeParse(job.data);
    if (!data.success) return;
    try {
      await this.engine.run(data.data.broadcastId, data.data.accountId);
    } catch (e) {
      // BullMQ guarda el error del trabajo en Redis: solo su tipo, nunca el texto (puede llevar datos de personas).
      throw new Error(e instanceof Error ? e.name : 'Error');
    }
  }
}
