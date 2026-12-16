import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { env } from '../../config/env.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { UsersService } from '../users/users.service.js';
import { trialNotice } from './notices.js';
import { PreferencesService } from './preferences.service.js';
import { PushService } from './push.service.js';

/** Hora de Bogotá (UTC-5, sin horario de verano) a la que se puede avisar: de 8:00 a 19:59. Fuera de ahí el aviso espera a la mañana. */
export function enHorarioDeAviso(ahora: Date): boolean {
  const hora = (ahora.getUTCHours() + 19) % 24;
  return hora >= 8 && hora < 20;
}

/**
 * A2 · Avisa por push a todo el equipo de una cuenta en prueba el día 4 y el día 5. Cada 15 minutos pide a Cuentas los avisos
 * que tocan (Cuentas los marca como enviados en un solo paso, así dos procesos nunca avisan dos veces) y los manda a cada
 * persona activa, salvo a quien silenció todos sus avisos. Un fallo en una cuenta no frena a las demás.
 * El mismo aviso sale dentro de la app (banner), que no depende de que la persona haya activado los avisos del celular.
 */
@Injectable()
export class TrialNoticeService {
  private readonly logger = new Logger(TrialNoticeService.name);
  private running = false;
  /** ¿Corre el programador automático en este proceso? Reusa el mismo interruptor del reloj de difusiones. */
  enabled: () => boolean = () => env().BROADCASTS_CLOCK_ENABLED;

  constructor(
    private readonly tenancy: TenancyService,
    private readonly users: UsersService,
    private readonly preferences: PreferencesService,
    private readonly push: PushService,
  ) {}

  @Cron('*/15 * * * *')
  async tick() {
    if (!this.enabled() || this.running) return;
    this.running = true;
    try {
      await this.runDue(new Date());
    } finally {
      this.running = false;
    }
  }

  /** Una vuelta con la hora dada (las pruebas controlan el reloj pasándola). */
  async runDue(ahora: Date): Promise<void> {
    if (!enHorarioDeAviso(ahora)) return;
    // Sin llaves de avisos en el servidor no se reclama nada: el aviso quedaría marcado como enviado sin haber salido.
    if (!this.push.publicKey().enabled) return;
    let reclamos: { accountId: string; dia: number }[];
    try {
      reclamos = await this.tenancy.reclamarAvisosDePrueba(ahora);
    } catch (e) {
      this.logger.error(`No se pudieron revisar las pruebas por vencer: ${(e as Error).name}`);
      return;
    }
    for (const { accountId, dia } of reclamos) {
      try {
        const members = await this.users.activeMembers(accountId);
        const silenciados = await this.preferences.valuesFor(accountId, members, 'silencio');
        const aviso = trialNotice(dia as 4 | 5);
        for (const m of members) {
          if (silenciados.get(m.userId) === 'ON') continue;
          // Una persona a la que no se le pudo avisar no frena a las demás.
          try {
            await this.push.sendToUser(accountId, m.userId, aviso);
          } catch (e) {
            this.logger.error(`Aviso de prueba (día ${dia}) no enviado a una persona de la cuenta ${accountId}: ${(e as Error).name}`);
          }
        }
      } catch (e) {
        // Solo la cuenta y el tipo de error: nada de datos de las personas.
        this.logger.error(`Aviso de prueba (día ${dia}) no enviado a la cuenta ${accountId}: ${(e as Error).name}`);
      }
    }
  }
}
