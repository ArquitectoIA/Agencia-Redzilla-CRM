import { Injectable } from '@nestjs/common';
import { withoutCrmContext } from '../agent.quotes.js';
import { proponerComoRedzy } from './mock-redzy.js';
import { AiProviderError, type AiCallInput, type AiCallResult, type AiProvider } from './ai-provider.js';

/**
 * Proveedor simulado para desarrollo y demos: responde sin llaves ni costo,
 * con reglas simples, y respeta el mismo contrato que los proveedores reales.
 * El modelo «mock-fail» siempre falla (sirve para probar el respaldo).
 */
@Injectable()
export class MockProvider implements AiProvider {
  readonly name = 'mock';

  async call<T>(input: AiCallInput<T>): Promise<AiCallResult<T>> {
    if (input.model === 'mock-fail') throw new AiProviderError('Fallo simulado del modelo principal', this.name);
    // Redzy, la asistente (D1): responde en su formato, no como agente de ventas.
    if (input.system.includes('REDZY_ASISTENTE')) {
      const frase = input.messages.filter((m) => m.role === 'user').at(-1)?.content ?? '';
      const propuesta = proponerComoRedzy(input.system, frase);
      const text = JSON.stringify(propuesta);
      return { text, data: input.schema ? (input.schema.parse(propuesta) as T) : undefined, inputTokens: Math.ceil((input.system.length + frase.length) / 4), outputTokens: Math.ceil(text.length / 4), cachedTokens: 0 };
    }
    // El contexto del CRM va pegado al primer mensaje: no es algo que haya dicho el cliente.
    const said = input.messages.filter((m) => m.role === 'user').map((m) => withoutCrmContext(m.content));
    const lastUser = said.at(-1) ?? '';
    const all = said.join(' ');
    const lower = lastUser.toLowerCase();
    const wantsHuman = /(asesor|humano|persona|llamar|llámame|hablar con)/.test(lower);
    const ready = /(comprar|lo quiero|pagar|cómo pago|como pago|me lo llevo|reservar|agendar)/.test(lower);
    const asksPrice = /(precio|cu[aá]nto|vale|cuesta|valor|tarifa)/.test(lower);
    // Preguntas que la IA de prueba no sabe responder (D4): no pasa a humano, solo avisa que no supo.
    const notSure = !wantsHuman && !ready && /(garant[ií]a|devoluci[oó]n|factura electr[oó]nica|domicilio|env[ií]o internacional)/.test(lower);
    const city = all.match(/\b(bogot[aá]|medell[ií]n|cali|barranquilla|cartagena|bucaramanga|pereira)\b/i)?.[0];

    const tags: string[] = [];
    if (asksPrice) tags.push('Pregunta precio');
    if (ready) tags.push('Listo para comprar');
    if (/caro|costoso|muy alto/.test(lower)) tags.push('Objeción: precio');
    if (!tags.length) tags.push('Interesado');

    let reply = '¡Hola! Gracias por escribirnos 😊 ¿Qué producto o servicio estás buscando?';
    if (asksPrice) reply = 'Con gusto te comparto la información de precios. ¿Me confirmas en qué ciudad estás para darte el valor exacto?';
    if (city && !asksPrice) reply = `¡Perfecto, en ${city} tenemos cobertura! ¿Para cuándo lo necesitas?`;
    if (notSure) reply = 'Déjame confirmarlo con el equipo y te cuento 🙏';
    if (ready || wantsHuman) reply = 'Ya te paso con un asesor para finalizar tu compra. En un momento te escribe 🙌';

    const qualification = [
      ...(city ? [{ key: 'ciudad', answer: city, quote: city }] : []),
      ...(asksPrice ? [{ key: 'necesidad', answer: 'Consulta de precios', quote: lastUser }] : []),
    ];
    const score = Math.min(100, 20 + tags.length * 15 + qualification.length * 15 + (ready ? 30 : 0));
    const summary = `Cliente${city ? ` de ${city}` : ''} ${asksPrice ? 'pregunta por precios' : 'muestra interés'}${ready ? ' y está listo para comprar' : ''}. Último mensaje: «${lastUser.slice(0, 90)}».`;

    const payload = {
      reply,
      handoff: ready || wantsHuman,
      notSure,
      handoffReason: ready ? 'Listo para comprar' : wantsHuman ? 'Pide un asesor' : null,
      tags,
      qualification,
      score,
      summary,
      nextAction: ready ? 'Enviar medio de pago y cerrar la venta' : 'Dar seguimiento con información de precios',
    };
    const text = input.schema ? JSON.stringify(payload) : input.task === 'SUMMARIZE' ? summary : reply;
    const data = input.schema ? (input.schema.parse(payload) as T) : undefined;
    const inputTokens = Math.ceil((input.system.length + all.length) / 4);
    return { text, data, inputTokens, outputTokens: Math.ceil(text.length / 4), cachedTokens: 0 };
  }
}
