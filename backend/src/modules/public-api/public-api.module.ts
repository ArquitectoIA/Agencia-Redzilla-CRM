import { Module } from '@nestjs/common';
import { env } from '../../config/env.js';
import { IdentityModule } from '../identity/identity.module.js';
import { ApiCallLogService } from './api-call-log.service.js';
import { ApiKeysController } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';
import { PublicPeopleController } from './public-people.controller.js';
import { COUNTER_STORE, RATE_LIMIT_PER_MINUTE, RateLimiter, RedisCounterStore } from './rate-limiter.js';

/** API pública: llaves por cuenta (administración con sesión), rutas /v1 (autenticadas con llave), límites y registro. */
@Module({
  imports: [IdentityModule],
  controllers: [ApiKeysController, PublicPeopleController],
  providers: [
    ApiKeysService,
    ApiCallLogService,
    RateLimiter,
    { provide: COUNTER_STORE, useFactory: () => new RedisCounterStore(env().REDIS_URL) },
    { provide: RATE_LIMIT_PER_MINUTE, useFactory: () => env().API_RATE_LIMIT_PER_MINUTE },
  ],
})
export class PublicApiModule {}
