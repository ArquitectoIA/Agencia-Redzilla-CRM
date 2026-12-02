import { Module } from '@nestjs/common';
import { env } from '../../config/env.js';
import { IdentityModule } from '../identity/identity.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { ApiCallLogService } from './api-call-log.service.js';
import { ApiKeysController } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';
import { IdempotencyService } from './idempotency.service.js';
import { PublicPeopleController } from './public-people.controller.js';
import { PublicTagsController } from './public-tags.controller.js';
import { RATE_LIMIT_PER_MINUTE, RateLimiter, RedisWindowStore, WINDOW_STORE } from './rate-limiter.js';

/** API pública: llaves por cuenta (administración con sesión), rutas /v1 (autenticadas con llave), límites, registro e idempotencia. */
@Module({
  imports: [IdentityModule, TagsModule],
  controllers: [ApiKeysController, PublicPeopleController, PublicTagsController],
  providers: [
    ApiKeysService,
    ApiCallLogService,
    IdempotencyService,
    IdempotencyInterceptor,
    RateLimiter,
    { provide: WINDOW_STORE, useFactory: () => new RedisWindowStore(env().REDIS_URL) },
    { provide: RATE_LIMIT_PER_MINUTE, useFactory: () => env().API_RATE_LIMIT_PER_MINUTE },
  ],
})
export class PublicApiModule {}
