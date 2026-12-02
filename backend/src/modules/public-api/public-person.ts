/** Forma mínima de lo que se lee de una persona; acepta el modelo completo sin depender de él. */
export interface PersonSource {
  id: string;
  name: string | null;
  city: string | null;
  language: string | null;
  customFields: unknown;
  createdAt: Date;
  updatedAt: Date;
  /** `retiredAt` puede faltar cuando la consulta ya trae solo los vigentes (lista de contactos). */
  identifiers: { type: string; value: string; retiredAt?: Date | null }[];
  tags: { tag: { name: string } }[];
}

export interface PublicPerson {
  id: string;
  name: string | null;
  city: string | null;
  language: string | null;
  customFields: unknown;
  identifiers: { type: string; value: string }[];
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Contrato estable de /v1/people. Se arma campo por campo a propósito: lo que se añada al modelo
 * interno (resumen de IA, puntaje, precalificación, notas, dueño) no llega a la API sin decidirlo.
 */
export function toPublicPerson(person: PersonSource): PublicPerson {
  return {
    id: person.id,
    name: person.name,
    city: person.city,
    language: person.language,
    customFields: person.customFields,
    identifiers: person.identifiers.filter((i) => !i.retiredAt).map((i) => ({ type: i.type, value: i.value })),
    tags: person.tags.map((t) => t.tag.name),
    createdAt: person.createdAt,
    updatedAt: person.updatedAt,
  };
}
