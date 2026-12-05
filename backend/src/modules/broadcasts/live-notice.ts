/**
 * Aviso en vivo `broadcast.updated` visto desde quien cambia una difusión (sender, ciclo de vida, motor). Lo implementa
 * `BroadcastCountersService.notify` (límite de 1 por segundo y filtro de quién la ve); aquí solo va la llave y la forma, para
 * que esos servicios no importen a `counters` (que ya importa a `sender`: sería un ciclo).
 */
export const BROADCAST_NOTICE = 'BROADCAST_NOTICE';

export interface BroadcastNotice {
  notify(accountId: string, broadcastId: string): void;
}

/** Avisa sin que un fallo del aviso llegue nunca a quien ya hizo su cambio. */
export function tell(notice: BroadcastNotice | undefined, accountId: string, broadcastId: string): void {
  try {
    notice?.notify(accountId, broadcastId);
  } catch {
    // el aviso es opcional: el cambio ya está confirmado
  }
}
