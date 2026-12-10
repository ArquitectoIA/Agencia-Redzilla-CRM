/**
 * Etiquetas «del sistema»: las pone la IA (y el equipo, a mano), tienen nombre en español y nacen solas en cada cuenta.
 * La clave es estable: permite restaurar el nombre de fábrica aunque la persona lo haya cambiado.
 */
export const SYSTEM_TAGS: { key: string; name: string; color: string }[] = [
  { key: 'QUIERE_COMPRAR', name: 'Quiere comprar', color: '#16a34a' },
  { key: 'PIDE_PRECIO', name: 'Pide precio', color: '#f59e0b' },
  { key: 'TIENE_DUDA', name: 'Tiene una duda', color: '#3b82f6' },
  { key: 'RECLAMO', name: 'Reclamo o queja', color: '#dc2626' },
  { key: 'URGENTE', name: 'Urgente', color: '#ea580c' },
];

/** Categoría con la que se crean, para agruparlas en el catálogo. */
export const SYSTEM_TAG_CATEGORY = 'sistema';

/** Las etiquetas del sistema que crea una persona llevan una clave que empieza así; las cinco de fábrica llevan la suya de arriba. */
export const PROPIA_PREFIX = 'PROPIA_';
/** ¿Es una de las cinco de fábrica? Esas no se pueden borrar. */
export const esDeFabrica = (systemKey: string | null | undefined): boolean => !!systemKey && SYSTEM_TAGS.some((t) => t.key === systemKey);
