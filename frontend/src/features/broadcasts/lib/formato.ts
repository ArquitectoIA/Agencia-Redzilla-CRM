const ZONA = "America/Bogota";

/** «15 de agosto de 2027, 3:30 p. m.» en hora de Colombia, sin importar dónde esté el navegador. */
export function fechaColombia(iso: string): string {
  const d = new Date(iso);
  const dia = new Intl.DateTimeFormat("es-CO", { timeZone: ZONA, day: "numeric", month: "long", year: "numeric" }).format(d);
  const hora = new Intl.DateTimeFormat("es-CO", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
  return `${dia}, ${hora}`;
}

/** 24,7 % (un decimal como mucho, coma decimal). */
export function porcentajeTexto(valor: number): string {
  return `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(valor)} %`;
}
