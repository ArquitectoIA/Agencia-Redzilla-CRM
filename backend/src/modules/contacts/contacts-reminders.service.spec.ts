import { describe, expect, it, vi } from 'vitest';
import { ContactsRemindersService } from './contacts-reminders.service.js';

const NOW = new Date('2026-12-12T12:00:00Z');
const tarea = (extra: object = {}) => ({ id: 't1', accountId: 'a1', personId: 'p1', assigneeId: 'u1', title: 'Escribirle a María', createdAt: new Date('2026-12-10T12:00:00Z'), onlyIfNoReply: false, ...extra });

function setup(tasks: object[], respondio = false, claimed = true) {
  const tasksService = { dueReminders: vi.fn(async () => tasks), claimReminder: vi.fn(async () => claimed), dismissReminder: vi.fn() };
  const inbox = { hasInboundSince: vi.fn(async () => respondio) };
  const events = { publish: vi.fn() };
  return { service: new ContactsRemindersService(tasksService as never, inbox as never, events as never), tasksService, inbox, events };
}

describe('ContactsRemindersService', () => {
  it('avisa a su responsable cuando llega la hora y solo una vez', async () => {
    const { service, tasksService, events } = setup([tarea()]);
    expect(await service.runDue(NOW)).toBe(1);
    expect(tasksService.claimReminder).toHaveBeenCalledWith('t1', NOW);
    expect(events.publish).toHaveBeenCalledWith('a1', 'task.due', { taskId: 't1', personId: 'p1', userId: 'u1', title: 'Escribirle a María' });
  });

  it('si otro servidor ya lo tomó, no avisa de nuevo', async () => {
    const { service, events } = setup([tarea()], false, false);
    expect(await service.runDue(NOW)).toBe(0);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('«solo si no responde»: si el cliente escribió, se cierra sin avisar', async () => {
    const { service, tasksService, inbox, events } = setup([tarea({ onlyIfNoReply: true })], true);
    expect(await service.runDue(NOW)).toBe(0);
    expect(inbox.hasInboundSince).toHaveBeenCalledWith('a1', 'p1', new Date('2026-12-10T12:00:00Z'));
    expect(tasksService.dismissReminder).toHaveBeenCalledWith('a1', 't1', expect.stringContaining('respondió'), NOW);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('«solo si no responde» y sigue sin responder: avisa', async () => {
    const { service, events } = setup([tarea({ onlyIfNoReply: true })], false);
    expect(await service.runDue(NOW)).toBe(1);
    expect(events.publish).toHaveBeenCalled();
  });

  it('un recordatorio común no consulta los chats', async () => {
    const { service, inbox } = setup([tarea()]);
    await service.runDue(NOW);
    expect(inbox.hasInboundSince).not.toHaveBeenCalled();
  });
});
