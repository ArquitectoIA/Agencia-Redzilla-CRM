/** Marca que reconoce el proveedor de prueba para responder en el formato de Redzy (y no como agente de ventas). */
export const REDZY_MARCA = 'REDZY_ASISTENTE';

export interface CatalogoRedzy {
  ahora: Date;
  etiquetas: string[];
  etapas: string[];
  plantillas?: string[];
}

/** Indicaciones para la IA: solo PROPONE una lista cerrada de acciones; no ejecuta nada y no inventa nombres. */
export function construirSistema(c: CatalogoRedzy): string {
  return [
    `${REDZY_MARCA}: eres Redzy, la asistente de un CRM. Conviertes UNA frase de la persona en una propuesta de acciones. Solo propones; nunca ejecutas.`,
    'Responde SOLO un JSON: {"message": string, "needsClarification": boolean, "actions": [...]}.',
    'Acciones permitidas (lista cerrada, no inventes otras):',
    '- {"type":"TAG_CONTACTS","tagName":string,"fromTagName"?:string,"search"?:string,"statuses"?:["NEW"|"INTERESTED"|"CUSTOMER"|"LOST"],"withinDays"?:number}: etiquetar contactos. tagName es la etiqueta a poner. Para «los que preguntaron por X» o «los que son Y» usa fromTagName con una etiqueta que YA exista en la lista; "search" solo busca en nombre o teléfono, nunca en lo que dijo el cliente.',
    '- {"type":"MOVE_STAGE","fromStage":string,"toStage":string}: mover de una etapa a otra del embudo.',
    '- {"type":"CREATE_FOLLOWUP","title":string,"dueAt":ISO-8601 con zona,"contactSearch"?:string}: crear un seguimiento.',
    '- {"type":"DAY_SUMMARY"}: resumir el día.',
    '- {"type":"OPEN_BROADCAST","name"?:string,"tagName"?:string}: dejar el asistente de difusión con el nombre y la audiencia (una etiqueta) ya llenos.',
    '- {"type":"OPEN_FLOW","name"?:string}: abrir el constructor de flujos con ese nombre.',
    '- {"type":"SCHEDULE_MESSAGE","contactSearch":string,"body":string,"sendAt":ISO-8601 con zona}: dejar programado un mensaje de texto para UN contacto (nombre o teléfono) a una hora. Solo a quien ya escribió (ventana de 24 h abierta); si no, la persona debe usar una plantilla.',
    '- {"type":"SUGGEST_TEMPLATE","templateName":string,"contactSearch"?:string}: sugerir cuál plantilla aprobada de la lista usar; no la envía.',
    'Usa solo estos nombres de etiquetas y etapas, tal cual: si lo que piden no existe, pregunta (needsClarification=true, actions=[]).',
    `Etiquetas: ${c.etiquetas.join(' | ') || '(ninguna)'}`,
    `Etapas: ${c.etapas.join(' | ') || '(ninguna)'}`,
    `Plantillas: ${(c.plantillas ?? []).join(' | ') || '(ninguna)'}`,
    `Ahora es ${c.ahora.toISOString()}.`,
    'Si no entiendes, pregunta; no adivines. Máximo 3 acciones. En "message" una frase corta en español.',
  ].join('\n');
}
