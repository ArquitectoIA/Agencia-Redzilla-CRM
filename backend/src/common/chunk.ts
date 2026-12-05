/** Parte una lista en grupos de a lo sumo `size`, para no pasar miles de valores en una sola consulta. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
}
