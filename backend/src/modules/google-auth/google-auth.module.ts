import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SignupModule } from '../signup/signup.module.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { GoogleAuthController } from './google-auth.controller.js';
import { GoogleAuthService } from './google-auth.service.js';
import { GoogleOAuthClient } from './google-oauth.client.js';

@Module({
  imports: [AuthModule, SignupModule, TenancyModule],
  controllers: [GoogleAuthController],
  providers: [GoogleAuthService, GoogleOAuthClient],
})
export class GoogleAuthModule {}
