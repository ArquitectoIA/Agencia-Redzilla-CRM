import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../common/decorators/auth.decorators.js';
import { setRefreshCookie } from '../auth/refresh-cookie.js';
import { SignupService } from './signup.service.js';
import { registerSchema, verifySchema, type RegisterInput, type VerifyInput } from './signup.schemas.js';

@Controller('auth/register')
export class SignupController {
  constructor(private readonly signup: SignupService) {}

  @Public()
  // Cada petición puede enviar un correo: tope por hora.
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @Post()
  @HttpCode(202)
  async register(@Body({ schema: registerSchema }) body: RegisterInput) {
    await this.signup.register(body);
    return { ok: true };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify')
  @HttpCode(200)
  async verify(@Body({ schema: verifySchema }) body: VerifyInput, @Res({ passthrough: true }) res: Response) {
    const result = await this.signup.verify(body);
    setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user };
  }
}
