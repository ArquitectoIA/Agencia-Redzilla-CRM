import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { BROADCASTS_QUEUE, JOBS_CONCURRENCY } from './engine.constants.js';
import { BroadcastEngineService, type BroadcastJob } from './engine.service.js';

/** Trabajador de la cola `broadcasts`: aparte del de `inbound-messages`, así las difusiones no frenan al chat (M31). */
@Processor(BROADCASTS_QUEUE, { concurrency: JOBS_CONCURRENCY })
export class BroadcastEngineProcessor extends WorkerHost {
  constructor(private readonly engine: BroadcastEngineService) {
    super();
  }

  async process(job: Job<BroadcastJob>) {
    await this.engine.run(job.data.broadcastId, job.data.accountId);
  }
}
