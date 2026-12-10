import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EventsService } from '../events/events.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { TasksService } from '../tasks/tasks.service.js';

const POR_VUELTA = 100;

/**
 * Recordatorios personales: un seguimiento marcado como recordatorio avisa a su responsable cuando llega la hora. Si se
 * creó con «solo si no responde» y el cliente escribió después de crearlo, ya no hace falta avisar y se cierra solo.
 * Cada recordatorio avisa una sola vez; lo que no se atiende queda como seguimiento vencido.
 * Vive en Contactos porque junta seguimientos y conversaciones sin que uno dependa del otro.
 */
@Injectable()
export class ContactsRemindersService {
  private readonly logger = new Logger(ContactsRemindersService.name);

  constructor(
    private readonly tasks: TasksService,
    private readonly inbox: InboxService,
    private readonly events: EventsService,
  ) {}

  @Cron('* * * * *')
  async tick() {
    try {
      await this.runDue();
    } catch (err) {
      this.logger.error(`El programador de recordatorios personales falló: ${(err as Error).message}`);
    }
  }

  /** Avisa los que ya llegaron a su hora. Devuelve cuántos avisó. */
  async runDue(now = new Date()): Promise<number> {
    let avisados = 0;
    for (const task of await this.tasks.dueReminders(now, POR_VUELTA)) {
      if (!(await this.tasks.claimReminder(task.id, now))) continue;
      if (task.onlyIfNoReply && task.personId && (await this.inbox.hasInboundSince(task.accountId, task.personId, task.createdAt))) {
        await this.tasks.dismissReminder(task.accountId, task.id, 'El cliente respondió: no hizo falta avisar', now);
        continue;
      }
      avisados++;
      await this.events.publish(task.accountId, 'task.due', { taskId: task.id, personId: task.personId, userId: task.assigneeId, title: task.title });
    }
    return avisados;
  }
}
