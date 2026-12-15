/** La frase del cliente que respalda un dato de la precalificación; vacía si no la hay o si es texto interno del sistema. */
export function citaDelCliente(quote: string | null | undefined): string {
  return quote && !quote.includes("[Contexto del CRM]") ? quote.trim() : "";
}
