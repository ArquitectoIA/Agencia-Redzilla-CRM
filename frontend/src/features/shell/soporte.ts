/** Enlace al WhatsApp de soporte (el número sale de `NEXT_PUBLIC_SOPORTE_WHATSAPP`; sin número, WhatsApp pide elegir el contacto). */
export function enlaceDeSoporte(mensaje = "Hola, necesito ayuda con Redzilla CRM.") {
  const numero = (process.env.NEXT_PUBLIC_SOPORTE_WHATSAPP ?? "").replace(/\D/g, "");
  const texto = encodeURIComponent(mensaje);
  return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
}

/** El de los botones de ayuda dentro de la app: el equipo sabe de qué cuenta le escriben. */
export function enlaceDeAyuda(cuenta: string | undefined) {
  return enlaceDeSoporte(cuenta ? `Hola, necesito ayuda con Redzilla CRM. Mi cuenta es «${cuenta}».` : undefined);
}
