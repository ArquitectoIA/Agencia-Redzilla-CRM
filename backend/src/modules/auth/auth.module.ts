import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ChannelsModule } from '../channels/channels.module.js';
import { SoporteModule } from '../soporte/soporte.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { PasswordResetService } from './password-reset.service.js';

@Global()
@Module({
  imports: [JwtModule.register({}), UsersModule, ChannelsModule, SoporteModule],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, PasswordResetService],
  exports: [AuthService, PasswordService, PasswordResetService, JwtModule],
})
export class AuthModule {}
