/** Un día de la conversación: su clave (fecha local, sin hora) y los mensajes de ese día, en el orden en que llegaron. */
export interface DiaDeMensajes<T> {
  clave: string;
  mensajes: T[];
}

/**
 * Reparte los mensajes por día (en la hora de quien los mira). Cada día se dibuja en su propio bloque, y así la etiqueta del día
 * que se queda pegada arriba la empuja la del día siguiente en vez de amontonarse con las demás.
 */
export function porDia<T extends { createdAt: string | Date }>(mensajes: readonly T[]): DiaDeMensajes<T>[] {
  const dias: DiaDeMensajes<T>[] = [];
  for (const m of mensajes) {
    const clave = new Date(m.createdAt).toDateString();
    const ultimo = dias[dias.length - 1];
    if (ultimo?.clave === clave) ultimo.mensajes.push(m);
    else dias.push({ clave, mensajes: [m] });
  }
  return dias;
}
