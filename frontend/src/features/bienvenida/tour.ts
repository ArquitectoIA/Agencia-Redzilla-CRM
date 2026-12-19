/** «Hacer el tour» de la bienvenida (C4): lo que Redzy señala, en orden, con una frase corta por zona. */
export const TOUR_DISPONIBLE = true;

/** Cada zona del tour lleva `data-tour="<id>"` en el computador y en el celular (dos anclajes por paso: se usa el que se ve). */
export type ZonaDelTour = "bandeja" | "contactos" | "pipeline" | "redzy" | "ayuda";

export interface PasoDelTour {
  zona: ZonaDelTour;
  titulo: string;
  /** Frase de Redzy en computador. */
  frase: string;
  /** Frase de Redzy en celular, cuando la zona está en otro lugar (el Embudo vive dentro de «Perfil»). */
  fraseCelular?: string;
}

export const PASOS_DEL_TOUR: PasoDelTour[] = [
  { zona: "bandeja", titulo: "Bandeja", frase: "Aquí llegan todos tus chats. Respondes a tus clientes desde un solo lugar." },
  { zona: "contactos", titulo: "Contactos", frase: "Tus clientes y su historial, ordenados y a un toque de distancia." },
  {
    zona: "pipeline",
    titulo: "Embudo",
    frase: "Mueve a cada cliente por tus etapas de venta y no pierdas ninguna oportunidad.",
    fraseCelular: "El Embudo está dentro de «Perfil». Ábrelo ahí para mover a tus clientes por etapas.",
  },
  { zona: "redzy", titulo: "Redzy", frase: "Soy yo. Pídeme una tarea en una frase, desde cualquier pantalla." },
  { zona: "ayuda", titulo: "Ayuda", frase: "¿Dudas? Aquí nos escribes, ves videos cortos y repites este tour cuando quieras." },
];

/** El elemento visible de una zona: en cada pantalla solo se ve uno de los dos anclajes (el otro está escondido). */
export function anclajeVisible(zona: ZonaDelTour, raiz: ParentNode = document): HTMLElement | null {
  const candidatos = Array.from(raiz.querySelectorAll<HTMLElement>(`[data-tour="${zona}"]`));
  return (
    candidatos.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }) ?? null
  );
}

/** Los pasos que esta persona puede ver ahora: según su cargo y su pantalla, hay zonas que no existen. */
export function pasosVisibles(raiz: ParentNode = document): PasoDelTour[] {
  return PASOS_DEL_TOUR.filter((p) => anclajeVisible(p.zona, raiz));
}
