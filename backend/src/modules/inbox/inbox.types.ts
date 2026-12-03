export const INBOUND_QUEUE = 'inbound-messages';

export type InboxView = 'all' | 'unanswered' | 'unread' | 'mine' | 'unassigned' | 'overdue' | 'bot' | 'handoff' | 'resolved';
export const INBOX_VIEWS: InboxView[] = ['unanswered', 'unread', 'mine', 'unassigned', 'overdue', 'bot', 'handoff', 'all', 'resolved'];

export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export class WindowClosedError extends Error {
  readonly code = 'WINDOW_CLOSED';
  constructor() {
    super('No se envió porque la ventana de 24 h cerró. Envía una plantilla.');
  }
}
