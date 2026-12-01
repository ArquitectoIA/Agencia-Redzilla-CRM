import { Injectable, OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';

/**
 * Hash de contraseñas con argon2id. verify() siempre hace el cálculo, aunque
 * no exista el usuario (hash ficticio), para no revelar qué correos existen.
 */
@Injectable()
export class PasswordService implements OnModuleInit {
  private dummyHash = '';

  async onModuleInit() {
    this.dummyHash = await argon2.hash('redzy-dummy-password-never-valid');
  }

  hash(password: string) {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(password: string, hash: string | undefined | null): Promise<boolean> {
    const ok = await argon2.verify(hash ?? this.dummyHash, password).catch(() => false);
    return Boolean(hash) && ok;
  }
}
