/** Respuesta simulada de Redzy (D1): lee la frase y devuelve una propuesta en el formato fijo, con reglas simples. Solo para pruebas y demos. */
export function proponerComoRedzy(system: string, frase: string): { message: string; needsClarification: boolean; actions: Record<string, unknown>[] } {
  const lista = (rotulo: string) => (new RegExp(`^${rotulo}: (.*)$`, 'm').exec(system)?.[1] ?? '').split(' | ').map((s) => s.trim()).filter((s) => s && !s.startsWith('('));
  const en = (txt: string) => txt.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const f = en(frase);
  const hallar = (opciones: string[]) => opciones.filter((o) => f.includes(en(o))).sort((a, b) => f.indexOf(en(a)) - f.indexOf(en(b)));
  const pregunta = (message: string) => ({ message, needsClarification: true, actions: [] });

  if (/resum/.test(f)) return { message: 'Te resumo el día.', needsClarification: false, actions: [{ type: 'DAY_SUMMARY' }] };
  const para = /\bpara ([\p{L}][\p{L}]*(?: [\p{L}][\p{L}]*)?)/iu.exec(frase)?.[1];
  if (/plantilla/.test(f)) {
    const [t] = hallar(lista('Plantillas'));
    const nombre = t ?? lista('Plantillas')[0];
    if (!nombre) return pregunta('No tienes plantillas aprobadas todavía.');
    return { message: `Te sugiero la plantilla «${nombre}».`, needsClarification: false, actions: [{ type: 'SUGGEST_TEMPLATE', templateName: nombre, ...(para ? { contactSearch: para } : {}) }] };
  }
  if (/program/.test(f) && /mensaje/.test(f)) {
    if (!para) return pregunta('¿Para quién es el mensaje? Dime el nombre del contacto.');
    const texto = /[«"]([^»"]+)[»"]/.exec(frase)?.[1] ?? 'Hola, ¿pudiste revisar lo que te envié?';
    return { message: `Dejo programado el mensaje para ${para}.`, needsClarification: false, actions: [{ type: 'SCHEDULE_MESSAGE', contactSearch: para, body: texto, sendAt: new Date(Date.now() + 3_600_000).toISOString() }] };
  }
  if (/difusion/.test(f)) return { message: 'Dejo la difusión lista para que la revises.', needsClarification: false, actions: [{ type: 'OPEN_BROADCAST', name: frase.slice(0, 60), ...(hallar(lista('Etiquetas'))[0] ? { tagName: hallar(lista('Etiquetas'))[0] } : {}) }] };
  if (/flujo/.test(f)) return { message: 'Abro la creación de un flujo con tu idea.', needsClarification: false, actions: [{ type: 'OPEN_FLOW', name: frase.slice(0, 60) }] };
  if (/etiquet/.test(f)) {
    const [tag] = hallar(lista('Etiquetas'));
    if (!tag) return pregunta('¿Con qué etiqueta? No encontré ninguna de tu lista en la frase.');
    // «los que preguntaron por precio» = los que ya tienen la etiqueta de esa pregunta (no se busca en lo que dijeron).
    const origen = /precio|cuanto/.test(f) ? lista('Etiquetas').find((t) => /(pregunta|pide) precio/.test(en(t))) : undefined;
    const dias = /semana/.test(f) ? 7 : /mes/.test(f) ? 30 : undefined;
    return { message: `Etiqueto con «${tag}».`, needsClarification: false, actions: [{ type: 'TAG_CONTACTS', tagName: tag, ...(origen ? { fromTagName: origen } : {}), ...(dias ? { withinDays: dias } : {}) }] };
  }
  if (/mueve|mover|pasa/.test(f)) {
    const etapas = hallar(lista('Etapas'));
    if (etapas.length < 2) return pregunta('¿De qué etapa a cuál? Dime las dos, como aparecen en tu embudo.');
    return { message: `Muevo de «${etapas[0]}» a «${etapas[1]}».`, needsClarification: false, actions: [{ type: 'MOVE_STAGE', fromStage: etapas[0], toStage: etapas[1] }] };
  }
  if (/seguimiento|recordar|recuerdame/.test(f)) {
    const dueAt = new Date(Date.now() + 86_400_000).toISOString();
    return { message: 'Creo el seguimiento para mañana.', needsClarification: false, actions: [{ type: 'CREATE_FOLLOWUP', title: frase.slice(0, 120), dueAt }] };
  }
  return pregunta('No te entendí bien. ¿Quieres etiquetar, mover de etapa, crear un seguimiento, preparar una difusión o ver el resumen del día?');
}
