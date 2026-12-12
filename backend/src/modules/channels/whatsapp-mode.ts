/** `settings.mode = 'COEXISTENCE'` marca el número en coexistencia; todo lo demás es la API de WhatsApp Business. */
export type WhatsappMode = 'API' | 'COEXISTENCE';

export function whatsappMode(settings: unknown): WhatsappMode {
  return (settings as { mode?: string } | null)?.mode === 'COEXISTENCE' ? 'COEXISTENCE' : 'API';
}
