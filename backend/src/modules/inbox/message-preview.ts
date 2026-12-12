/** Lo que dice la fila de la lista cuando el mensaje no trae texto: «Imagen», «Sticker», «Ubicación»… */
export function vistaPreviaDelTipo(type: string, payload?: Record<string, unknown>): string {
  if (type === 'IMAGE') return payload?.kind === 'sticker' ? 'Sticker' : 'Imagen';
  const etiquetas: Record<string, string> = {
    AUDIO: 'Audio',
    VIDEO: 'Video',
    DOCUMENT: 'Documento',
    LOCATION: 'Ubicación',
    INTERACTIVE: 'Respuesta a un botón',
    UNSUPPORTED: 'Mensaje no compatible',
    CALL: 'Llamada',
  };
  return etiquetas[type] ?? 'Mensaje';
}
