import type { SaveAutomation } from "./api/automations.service";

/** Plantillas para empezar en un clic (valores por defecto que ya funcionan). */
export const AUTOMATION_TEMPLATES: (SaveAutomation & { description: string })[] = [
  {
    name: "Palabra clave «precio» → etiqueta y nota",
    description: "Cuando alguien pregunta el precio, lo etiqueta y deja una nota para el asesor.",
    trigger: { type: "MESSAGE_RECEIVED", keywords: ["precio", "cuánto", "cuanto", "valor"] },
    graph: {
      nodes: [
        { id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } },
        { id: "a1", position: { x: 0, y: 140 }, data: { kind: "action", action: "add_tag", tagName: "Pregunta precio" } },
        { id: "a2", position: { x: 0, y: 280 }, data: { kind: "action", action: "internal_note", text: "Preguntó por precios: envía la propuesta del plan que mencionó." } },
      ],
      edges: [
        { id: "e1", source: "t", target: "a1" },
        { id: "e2", source: "a1", target: "a2" },
      ],
    },
  },
  {
    name: "Fuera de horario → aviso y asesor por turno",
    description: "Si escriben fuera del horario, avisa cuándo los contactan; si no, asigna por turno.",
    trigger: { type: "CONVERSATION_CREATED" },
    graph: {
      nodes: [
        { id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } },
        { id: "c", position: { x: 0, y: 140 }, data: { kind: "condition", field: "within_business_hours" } },
        { id: "a1", position: { x: -200, y: 300 }, data: { kind: "action", action: "assign_round_robin" } },
        { id: "a2", position: { x: 200, y: 300 }, data: { kind: "action", action: "send_message", text: "¡Gracias por escribirnos! Nuestro equipo te responde mañana desde las 8:00 a. m. 🙌" } },
      ],
      edges: [
        { id: "e1", source: "t", target: "c" },
        { id: "e2", source: "c", target: "a1", sourceHandle: "yes" },
        { id: "e3", source: "c", target: "a2", sourceHandle: "no" },
      ],
    },
  },
  {
    name: "Listo para comprar → seguimiento en 2 horas",
    description: "Cuando la IA etiqueta «Listo para comprar», espera 2 horas y avisa al equipo si sigue abierta.",
    trigger: { type: "TAG_ADDED", tagName: "Listo para comprar" },
    graph: {
      nodes: [
        { id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } },
        { id: "w", position: { x: 0, y: 140 }, data: { kind: "wait", minutes: 120 } },
        { id: "a1", position: { x: 0, y: 280 }, data: { kind: "action", action: "internal_note", text: "⏰ Han pasado 2 horas desde que estaba lista para comprar. ¿Ya se envió el cobro?" } },
      ],
      edges: [
        { id: "e1", source: "t", target: "w" },
        { id: "e2", source: "w", target: "a1" },
      ],
    },
  },
];
