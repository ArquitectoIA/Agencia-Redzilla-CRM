/** Enlace al WhatsApp de soporte (el número sale de `NEXT_PUBLIC_SOPORTE_WHATSAPP`; sin número, WhatsApp pide elegir el contacto). */
export function enlaceDeSoporte(mensaje = "Hola, necesito ayuda con Redzilla CRM.") {
  const numero = (process.env.NEXT_PUBLIC_SOPORTE_WHATSAPP ?? "").replace(/\D/g, "");
  const texto = encodeURIComponent(mensaje);
  return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
}
