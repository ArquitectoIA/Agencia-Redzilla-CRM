import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SignupModule } from '../signup/signup.module.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { FacebookAuthController } from './facebook-auth.controller.js';
import { FacebookAuthService } from './facebook-auth.service.js';
import { FacebookOAuthClient } from './facebook-oauth.client.js';

@Module({
  imports: [AuthModule, SignupModule, TenancyModule],
  controllers: [FacebookAuthController],
  providers: [FacebookAuthService, FacebookOAuthClient],
})
export class FacebookAuthModule {}
