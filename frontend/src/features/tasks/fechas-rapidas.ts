import { addDays, set } from "date-fns";

/** Saltos de fecha de un toque: cuentan desde hoy y conservan la hora que ya tenía el seguimiento. */
export const FECHAS_RAPIDAS = [
  { texto: "Mañana", dias: 1 },
  { texto: "En 3 días", dias: 3 },
  { texto: "En 1 semana", dias: 7 },
].map(({ texto, dias }) => ({
  texto,
  aplicar: (actual: Date) => set(addDays(new Date(), dias), { hours: actual.getHours(), minutes: actual.getMinutes(), seconds: 0, milliseconds: 0 }),
}));
