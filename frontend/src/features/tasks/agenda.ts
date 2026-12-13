import { addDays, endOfMonth, endOfWeek, endOfYear, format, isSameDay, startOfDay, startOfMonth, startOfWeek, startOfYear } from "date-fns";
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

/** El color de cada equipo: solo borde y letra, para no pelear con el color del tipo en la tarjeta. */
export const COLOR_EQUIPO: Record<TaskTeam, string> = { VENTAS: "var(--info)", SOPORTE: "#8b5cf6", OTROS: "var(--muted)" };

export type Estado = "HECHO" | "PENDIENTE" | "ATRASADO" | "DESCARTADA";
/** El estado sale solo de la tarea: hecha, por hacer, o pasada de su fecha y hora. */
export const ESTADOS: Record<Estado, { texto: string; color: string }> = {
  HECHO: { texto: "Hecho", color: "var(--success)" },
  PENDIENTE: { texto: "Pendiente", color: "#eab308" },
  ATRASADO: { texto: "Vencida", color: "var(--danger)" },
  DESCARTADA: { texto: "Descartada", color: "var(--muted)" },
};
export function estadoDe(t: Task, ahora: Date): Estado {
  if (t.status === "DONE") return "HECHO";
  if (t.status === "DISMISSED") return "DESCARTADA";
  return new Date(t.dueAt) < ahora ? "ATRASADO" : "PENDIENTE";
}
export const COLOR_PRIORIDAD: Record<TaskPriority, string> = { ALTA: "var(--danger)", MEDIA: "#ea580c", BAJA: "var(--muted)" };

/** Las columnas de una tarjeta cuando hay ancho: las usan la tarjeta y la fila de rótulos, para que queden alineadas. */
export const COLUMNAS = "@[46rem]:grid @[46rem]:grid-cols-[1.5rem_minmax(0,1fr)_5.75rem_5rem_5.5rem_4.5rem_7.25rem] @[46rem]:items-center @[46rem]:gap-3";

/** Una tarea antigua sin clase es un seguimiento; sin equipo cae en «Otros». */
export const tipoDe = (t: Task): TaskKind => t.kind ?? "SEGUIMIENTO";
export const equipoDe = (t: Task): TaskTeam => t.team ?? "OTROS";

export type Vista = "pendientes" | "vencidas" | "finalizadas" | "descartadas" | "dia";

/** El tramo que abarca el tablero. */
export type Periodo = "semana" | "mes" | "anio";
export const PERIODOS: Record<Periodo, string> = { semana: "Semana", mes: "Mes", anio: "Año" };
const TRAMOS: Record<Periodo, [(d: Date) => Date, (d: Date) => Date]> = {
  semana: [(d) => startOfWeek(d, { weekStartsOn: 1 }), (d) => endOfWeek(d, { weekStartsOn: 1 })],
  mes: [startOfMonth, endOfMonth],
  anio: [startOfYear, endOfYear],
};

/** Lo que entra al tablero: lo abierto que vence hasta que acabe el tramo (con lo arrastrado) y lo hecho dentro de él. Lo descartado no va. */
export function delPeriodo(periodo: Periodo, abiertas: Task[], cerradas: Task[], ahora: Date): Task[] {
  const [inicio, fin] = TRAMOS[periodo];
  const desde = inicio(ahora);
  const hasta = fin(ahora);
  const terminadas = cerradas.filter((t) => {
    if (t.status !== "DONE") return false;
    const d = new Date(t.completedAt ?? t.dueAt);
    return d >= desde && d <= hasta;
  });
  return [...abiertas.filter((t) => fecha(t) <= hasta), ...terminadas].sort(fijadasYHora);
}

/** El color pastel de un tipo sobre el fondo de la tarjeta (sirve igual en tema claro y oscuro). */
export const tinte = (color: string, porcentaje: number) => `color-mix(in oklab, ${color} ${porcentaje}%, var(--surface))`;

export interface Grupo {
  titulo: string;
  tareas: Task[];
  /** Se separa solo con una línea, sin rótulo a la vista (el nombre queda para lector de pantalla). */
  sinTitulo?: boolean;
  /** El grupo de lo que se pasó de fecha se pinta en rojo. */
  alerta?: boolean;
}

const fecha = (t: Task) => new Date(t.dueAt);
const porHora = (a: Task, b: Task) => fecha(a).getTime() - fecha(b).getTime();
/** Lo fijado va primero; lo demás, por hora. */
const fijadasYHora = (a: Task, b: Task) => Number(!!b.pinned) - Number(!!a.pinned) || porHora(a, b);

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

/** El avance de la semana: lo hecho contra eso más lo que todavía se debe hasta el domingo (incluido lo arrastrado). Vacío si no toca nada. */
export function avanceSemana(abiertas: Task[], cerradas: Task[], ahora: Date): { hechas: number; total: number; porcentaje: number | null } {
  const desde = startOfWeek(ahora, { weekStartsOn: 1 });
  const hasta = endOfWeek(ahora, { weekStartsOn: 1 });
  const hechas = cerradas.filter((t) => t.status === "DONE" && new Date(t.completedAt ?? t.dueAt) >= desde).length;
  const total = hechas + abiertas.filter((t) => fecha(t) <= hasta).length;
  return { hechas, total, porcentaje: total ? Math.round((hechas / total) * 100) : null };
}

/** Los números de las pestañas: lo que aún no llega a su hora y lo que ya se pasó. */
export function resumir(abiertas: Task[], ahora: Date) {
  const vencidas = abiertas.filter((t) => fecha(t) < ahora).length;
  return { pendientes: abiertas.length - vencidas, vencidas };
}

/** Qué se muestra en la lista según la pestaña o el día del calendario elegido. */
export function agrupar(vista: Vista, abiertas: Task[], cerradas: Task[], dia: Date, ahora: Date): Grupo[] {
  const orden = [...abiertas].sort(porHora);
  // Lo descartado vive solo en su pestaña.
  const hechas = cerradas.filter((t) => t.status === "DONE");
  const delDia = (lista: Task[], d: Date) => lista.filter((t) => isSameDay(fecha(t), d));
  let grupos: Grupo[];
  switch (vista) {
    case "vencidas":
      grupos = porDia(orden.filter((t) => fecha(t) < ahora), ahora, true);
      break;
    case "finalizadas":
      grupos = porDia([...hechas].sort(porHora), ahora);
      break;
    case "descartadas":
      grupos = porDia(cerradas.filter((t) => t.status === "DISMISSED").sort(porHora), ahora);
      break;
    case "dia":
      // En el día de hoy no hace falta rótulo: la pestaña ya lo dice.
      grupos = [{ titulo: "Agendadas", sinTitulo: isSameDay(dia, ahora), tareas: delDia(orden, dia) }, { titulo: "Finalizadas", sinTitulo: true, tareas: delDia(hechas, dia).sort(porHora) }];
      break;
    default:
      grupos = porDia(orden.filter((t) => fecha(t) >= ahora), ahora);
  }
  return grupos.filter((g) => g.tareas.length).map((g) => ({ ...g, tareas: [...g.tareas].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)) }));
}

/** Lo encontrado al buscar: lo abierto primero y después lo cerrado, cada uno por día. */
export function encontradas(abiertas: Task[], cerradas: Task[], ahora: Date): Grupo[] {
  return porDia([...[...abiertas].sort(porHora), ...[...cerradas].sort(porHora)], ahora);
}

/** Si el texto aparece en el título, la nota, el resultado o el nombre del contacto (sin fijarse en tildes ni mayúsculas). */
export function coincideTexto(t: Task, busqueda: string) {
  const plano = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  return plano([t.title, t.notes, t.outcome, t.person?.name].filter(Boolean).join(" ")).includes(plano(busqueda.trim()));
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
