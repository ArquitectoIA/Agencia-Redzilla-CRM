import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { ApiKeysController } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';
import { PublicPeopleController } from './public-people.controller.js';

/** API pública: llaves por cuenta (administración con sesión) y rutas /v1 (autenticadas con llave). */
@Module({
  imports: [IdentityModule],
  controllers: [ApiKeysController, PublicPeopleController],
  providers: [ApiKeysService],
})
export class PublicApiModule {}
