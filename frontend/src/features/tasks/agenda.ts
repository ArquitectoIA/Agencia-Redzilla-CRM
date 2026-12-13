import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarHeart, CheckSquare, PhoneCall, Repeat, type LucideIcon } from "lucide-react";
import type { Task, TaskCumplimiento, TaskKind, TaskPriority, TaskRepeat, TaskTeam } from "./types";

/** Las clases de tarea de la agenda, con su color (la raya de cada fila) y su ícono. */
export const TIPOS: Record<TaskKind, { texto: string; icono: LucideIcon; color: string; ejemplo: string }> = {
  SEGUIMIENTO: { texto: "Seguimiento", icono: Repeat, color: "var(--brand)", ejemplo: "Preguntar si revisó la cotización" },
  CONTACTAR: { texto: "Contactar", icono: PhoneCall, color: "var(--info)", ejemplo: "Llamar para confirmar el pago" },
  CITA: { texto: "Agendamiento", icono: CalendarHeart, color: "var(--success)", ejemplo: "Demo con el cliente" },
  TAREA: { texto: "Tarea", icono: CheckSquare, color: "var(--warning)", ejemplo: "Preparar la propuesta" },
};

export const EQUIPOS: Record<TaskTeam, string> = { VENTAS: "Ventas", SOPORTE: "Soporte", OTROS: "Otros" };

export const PRIORIDADES: Record<TaskPriority, string> = { ALTA: "Alta", MEDIA: "Media", BAJA: "Baja" };
export const REPETICIONES: Record<TaskRepeat, string> = { SEMANAL: "Cada semana", MENSUAL: "Cada mes" };

/** Una tarea antigua sin clase es un seguimiento; sin equipo cae en «Otros». */
export const tipoDe = (t: Task): TaskKind => t.kind ?? "SEGUIMIENTO";
export const equipoDe = (t: Task): TaskTeam => t.team ?? "OTROS";

export type Vista = "hoy" | "atrasadas" | "proximas" | "hechas" | "dia";

/** El color pastel de un tipo sobre el fondo de la tarjeta (sirve igual en tema claro y oscuro). */
export const tinte = (color: string, porcentaje: number) => `color-mix(in oklab, ${color} ${porcentaje}%, var(--surface))`;

export interface Grupo {
  titulo: string;
  tareas: Task[];
  /** El grupo de lo que se pasó de fecha se pinta en rojo. */
  alerta?: boolean;
}

const fecha = (t: Task) => new Date(t.dueAt);
const porHora = (a: Task, b: Task) => fecha(a).getTime() - fecha(b).getTime();

export function nombreDelDia(d: Date, hoy: Date) {
  if (isSameDay(d, hoy)) return "Hoy";
  if (isSameDay(d, addDays(hoy, 1))) return "Mañana";
  if (isSameDay(d, addDays(hoy, -1))) return "Ayer";
  const t = format(d, "EEEE d 'de' MMMM", { locale: es });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function porDia(tareas: Task[], hoy: Date, alerta?: boolean): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const t of tareas) {
    const titulo = nombreDelDia(fecha(t), hoy);
    const g = grupos.get(titulo) ?? { titulo, tareas: [], alerta };
    g.tareas.push(t);
    grupos.set(titulo, g);
  }
  return [...grupos.values()];
}

/** Lo que se cerró ese día, aunque su fecha fuera otra: completar algo atrasado también cuenta como avance. */
export const cerradasElDia = (cerradas: Task[], d: Date) => cerradas.filter((t) => isSameDay(new Date(t.completedAt ?? t.dueAt), d));

/** Los números de las cuatro pestañas. «Atrasadas» es lo que ya pasó de su hora; «Hoy», lo pendiente con fecha de hoy. */
export function resumir(abiertas: Task[], ahora: Date) {
  const manana = startOfDay(addDays(ahora, 1));
  return {
    hoy: abiertas.filter((t) => isSameDay(fecha(t), ahora)).length,
    atrasadas: abiertas.filter((t) => fecha(t) < ahora).length,
    proximas: abiertas.filter((t) => fecha(t) >= manana).length,
  };
}

/** Qué se muestra en la tabla según la tarjeta o el día del calendario elegido. */
export function agrupar(vista: Vista, abiertas: Task[], cerradas: Task[], dia: Date, ahora: Date): Grupo[] {
  const manana = startOfDay(addDays(ahora, 1));
  const orden = [...abiertas].sort(porHora);
  const delDia = (lista: Task[], d: Date) => lista.filter((t) => isSameDay(fecha(t), d));
  let grupos: Grupo[];
  switch (vista) {
    case "atrasadas":
      grupos = porDia(orden.filter((t) => fecha(t) < ahora), ahora, true);
      break;
    case "proximas":
      grupos = porDia(orden.filter((t) => fecha(t) >= manana), ahora);
      break;
    case "hechas":
      grupos = porDia([...cerradas].sort((a, b) => porHora(b, a)), ahora);
      break;
    case "dia":
      grupos = [{ titulo: "Agendadas", tareas: delDia(orden, dia) }, { titulo: "Cerradas", tareas: delDia(cerradas, dia).sort(porHora) }];
      break;
    default:
      grupos = [
        { titulo: "Atrasadas de días anteriores", tareas: orden.filter((t) => fecha(t) < startOfDay(ahora)), alerta: true },
        { titulo: "Para hoy", tareas: delDia(orden, ahora) },
        { titulo: "Cerradas hoy", tareas: cerradasElDia(cerradas, ahora).sort(porHora) },
      ];
  }
  return grupos.filter((g) => g.tareas.length);
}

export interface Cumplimiento {
  /** Ya cerradas como hechas. */
  hechas: number;
  /** De las hechas, las que se cerraron el día que tocaba o antes. */
  aTiempo: number;
  /** Pasó su hora y siguen abiertas. */
  vencidas: number;
  /** Abiertas que todavía no llegan a su hora. */
  porHacer: number;
  /** Hechas sobre lo que ya debía estar hecho; vacío si aún no tocaba nada. */
  porcentaje: number | null;
}

export function medir(tareas: TaskCumplimiento[], ahora: Date): Cumplimiento {
  const hechas = tareas.filter((t) => t.status === "DONE");
  const abiertas = tareas.filter((t) => t.status === "OPEN");
  const vencidas = abiertas.filter((t) => new Date(t.dueAt) < ahora).length;
  const aTiempo = hechas.filter((t) => startOfDay(new Date(t.completedAt ?? t.dueAt)) <= startOfDay(new Date(t.dueAt))).length;
  const debidas = hechas.length + vencidas;
  return { hechas: hechas.length, aTiempo, vencidas, porHacer: abiertas.length - vencidas, porcentaje: debidas ? Math.round((hechas.length / debidas) * 100) : null };
}
