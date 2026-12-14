import { addDays, format } from "date-fns";
import type { Task } from "./types";

/** Domingo de Pascua (algoritmo de Gauss/Butcher): de él salen los festivos que se mueven. */
function pascua(anio: number) {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(anio, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}

/** Si cae en otro día, pasa al lunes siguiente (Ley Emiliani). */
const alLunes = (d: Date) => addDays(d, (8 - d.getDay()) % 7);
const clave = (d: Date) => format(d, "yyyy-MM-dd");

const porAnio = new Map<number, Map<string, string>>();
function festivosDe(anio: number) {
  let dias = porAnio.get(anio);
  if (dias) return dias;
  const fijo = (mes: number, dia: number) => new Date(anio, mes - 1, dia);
  const p = pascua(anio);
  const lista: [Date, string][] = [
    [fijo(1, 1), "Año Nuevo"],
    [alLunes(fijo(1, 6)), "Reyes Magos"],
    [alLunes(fijo(3, 19)), "San José"],
    [addDays(p, -3), "Jueves Santo"],
    [addDays(p, -2), "Viernes Santo"],
    [fijo(5, 1), "Día del Trabajo"],
    [alLunes(addDays(p, 39)), "Ascensión"],
    [alLunes(addDays(p, 60)), "Corpus Christi"],
    [alLunes(addDays(p, 68)), "Sagrado Corazón"],
    [alLunes(fijo(6, 29)), "San Pedro y San Pablo"],
    [fijo(7, 20), "Independencia"],
    [fijo(8, 7), "Batalla de Boyacá"],
    [alLunes(fijo(8, 15)), "Asunción"],
    [alLunes(fijo(10, 12)), "Día de la Raza"],
    [alLunes(fijo(11, 1)), "Todos los Santos"],
    [alLunes(fijo(11, 11)), "Independencia de Cartagena"],
    [fijo(12, 8), "Inmaculada Concepción"],
    [fijo(12, 25), "Navidad"],
  ];
  dias = new Map(lista.map(([d, nombre]) => [clave(d), nombre]));
  porAnio.set(anio, dias);
  return dias;
}

/** El nombre del festivo colombiano de ese día, si lo es. */
export const festivo = (d: Date): string | undefined => festivosDe(d.getFullYear()).get(clave(d));

/** Dos tareas de la misma persona con menos de esto entre una y otra se estorban. */
const MARGEN_MIN = 30;

/**
 * Lo que conviene saber antes de agendar en ese momento: festivo, domingo, fuera del horario
 * (lunes a viernes de 8 a 18, sábado de 8 a 13) o cruce con otra tarea de la misma persona. Avisa, no impide.
 */
export function avisosDe(cuando: Date, asignado: string, abiertas: Task[], propia?: string): string[] {
  if (Number.isNaN(cuando.getTime())) return [];
  const avisos: string[] = [];
  const fiesta = festivo(cuando);
  const dia = cuando.getDay();
  const hora = cuando.getHours() + cuando.getMinutes() / 60;
  if (fiesta) avisos.push(`Ese día es festivo: ${fiesta}.`);
  else if (dia === 0) avisos.push("Ese día es domingo.");
  else if (hora < 8 || hora > (dia === 6 ? 13 : 18)) avisos.push("Esa hora está fuera del horario laboral.");
  const choques = abiertas.filter((t) => t.id !== propia && t.assigneeId === asignado && Math.abs(new Date(t.dueAt).getTime() - cuando.getTime()) < MARGEN_MIN * 60_000);
  if (choques[0]) avisos.push(`Se cruza con «${choques[0].title}» a las ${format(new Date(choques[0].dueAt), "HH:mm")}${choques.length > 1 ? ` y ${choques.length - 1} más` : ""}.`);
  return avisos;
}
