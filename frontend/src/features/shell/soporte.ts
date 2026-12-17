/**
 * Enlace al WhatsApp de soporte. El número lo fija el equipo en el administrador (A7); si no hay uno guardado se usa el que sale de
 * `NEXT_PUBLIC_SOPORTE_WHATSAPP`, y sin ninguno WhatsApp pide elegir el contacto.
 */
export function enlaceDeSoporte(mensaje = "Hola, necesito ayuda con Redzilla CRM.", numeroDelPanel?: string | null) {
  const numero = (numeroDelPanel || process.env.NEXT_PUBLIC_SOPORTE_WHATSAPP || "").replace(/\D/g, "");
  const texto = encodeURIComponent(mensaje);
  return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
}

/** El de los botones de ayuda dentro de la app: el equipo sabe de qué cuenta le escriben. */
export function enlaceDeAyuda(cuenta: string | undefined, numeroDelPanel?: string | null) {
  return enlaceDeSoporte(cuenta ? `Hola, necesito ayuda con Redzilla CRM. Mi cuenta es «${cuenta}».` : undefined, numeroDelPanel);
}
