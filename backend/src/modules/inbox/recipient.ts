import type { IdentifierType } from '../../generated/prisma/client.js';

export interface RecipientCandidate {
  type: IdentifierType;
  value: string;
  retiredAt?: Date | null;
}

/** Identificador al que se le escribe: el primero de los tipos aceptados por el canal que no esté retirado. */
export function pickRecipient<T extends RecipientCandidate>(identifiers: T[], accepted: IdentifierType[]): T | undefined {
  for (const type of accepted) {
    const found = identifiers.find((i) => i.type === type && !i.retiredAt);
    if (found) return found;
  }
  return undefined;
}
