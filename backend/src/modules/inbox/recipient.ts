import type { IdentifierType } from '../../generated/prisma/client.js';

export interface RecipientCandidate {
  type: IdentifierType;
  value: string;
  retiredAt?: Date | null;
  createdAt?: Date;
}

/** Identificador al que se le escribe: el primero de los tipos aceptados por el canal que no esté retirado. */
export function pickRecipient<T extends RecipientCandidate>(identifiers: T[], accepted: IdentifierType[]): T | undefined {
  for (const type of accepted) {
    const current = identifiers.filter((i) => i.type === type && !i.retiredAt);
    if (!current.length) continue;
    // Si hubiera más de uno vigente, se escribe al más reciente.
    return current.reduce((newest, i) => ((i.createdAt?.getTime() ?? 0) > (newest.createdAt?.getTime() ?? 0) ? i : newest));
  }
  return undefined;
}
