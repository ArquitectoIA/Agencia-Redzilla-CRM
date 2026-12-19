import { enlaceDeChat } from './recepcion.js';

/** Largo máximo del mensaje inicial: WhatsApp acepta mucho más, pero un enlace larguísimo se rompe al pegarlo. */
export const MENSAJE_MAX = 500;

/** Texto del botón en el sitio del cliente. */
export const TEXTO_DEL_BOTON = 'Escríbenos por WhatsApp';

/** Lo que cierra un atributo o abre una etiqueta: todo texto del cliente pasa por aquí antes de entrar al HTML. */
export function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Mensaje inicial listo para el enlace: sin caracteres de control, sin espacios de sobra y dentro del tope. */
export function normalizarMensaje(crudo: string | undefined): string {
  // eslint-disable-next-line no-control-regex
  const limpio = (crudo ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim();
  return limpio.slice(0, MENSAJE_MAX);
}

/**
 * El enlace de chat y el código para pegar en una página web. Lleva solo el número y el mensaje: ninguna llave, token ni
 * identificador interno. El estilo va dentro del propio enlace para que funcione en cualquier sitio (verde oscuro con letra
 * blanca para que se lea bien, y mínimo 44 px de alto para tocarlo en el celular).
 */
export function codigoDelBoton(numero: string, mensaje: string): { enlace: string; html: string } {
  const enlace = enlaceDeChat(numero, mensaje || undefined);
  const estilo = [
    'display:inline-flex',
    'align-items:center',
    'justify-content:center',
    'box-sizing:border-box',
    'min-height:44px',
    'padding:10px 20px',
    'border-radius:999px',
    'background:#075e54',
    'color:#ffffff',
    'font:600 16px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
    'text-decoration:none',
  ].join(';');
  const html = `<a href="${escaparHtml(enlace)}" target="_blank" rel="noopener noreferrer" style="${estilo}">${TEXTO_DEL_BOTON}</a>`;
  return { enlace, html };
}
