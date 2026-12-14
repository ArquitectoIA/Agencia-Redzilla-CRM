import { ApiError } from "@/lib/api/client";
import type { ChainStepInput, Provider, ProvidersView } from "../api/ai-agent.service";

/** Cuántas llaves propias se encadenan: si una se agota, responde la siguiente (igual que en el servidor). */
export const MAX_LLAVES = 3;

/** Los tres proveedores con plan gratuito que explica la guía, con lo que una persona no técnica necesita saber de cada uno. */
export interface ProveedorGuia {
  provider: Extract<Provider, "groq" | "gemini" | "openrouter">;
  nombre: string;
  /** Una línea, sin palabras técnicas */
  resumen: string;
  /** Dónde se saca la llave */
  enlace: string;
  /** Cómo se llama el botón que hay que tocar en la página del proveedor */
  boton: string;
  /** Con qué empieza la llave (solo para avisar si lo pegado no parece de este proveedor) */
  prefijo: string;
  captura: string;
  pasos: string[];
}

export const PROVEEDORES_GUIA: ProveedorGuia[] = [
  {
    provider: "groq",
    nombre: "Groq",
    resumen: "Muy rápido y gratis. No usa tus mensajes para entrenarse. Es el más fácil para empezar.",
    enlace: "https://console.groq.com/keys",
    boton: "Create API Key",
    prefijo: "gsk_",
    captura: "/guia-ia/groq.svg",
    pasos: ["Entra con tu cuenta de Google o con tu correo.", "Toca el botón «Create API Key».", "Ponle el nombre «Redzy» y toca «Submit».", "Copia la llave que aparece: solo se muestra una vez."],
  },
  {
    provider: "gemini",
    nombre: "Google Gemini",
    resumen: "Gratis con tu cuenta de Google. Con el plan gratuito, Google puede usar los mensajes para mejorar sus productos.",
    enlace: "https://aistudio.google.com/apikey",
    boton: "Create API key",
    prefijo: "AIza",
    captura: "/guia-ia/gemini.svg",
    pasos: ["Entra con tu cuenta de Google.", "Toca el botón «Create API key».", "Elige un proyecto (o crea uno nuevo) y confirma.", "Copia la llave que aparece."],
  },
  {
    provider: "openrouter",
    nombre: "OpenRouter",
    resumen: "Reúne muchos modelos gratuitos. Con los modelos gratuitos, el proveedor puede usar los mensajes para mejorar.",
    enlace: "https://openrouter.ai/keys",
    boton: "Create Key",
    prefijo: "sk-or-",
    captura: "/guia-ia/openrouter.svg",
    pasos: ["Entra con tu cuenta de Google o con tu correo.", "Toca el botón «Create Key».", "Ponle el nombre «Redzy» y confirma.", "Copia la llave que aparece: solo se muestra una vez."],
  },
];

/** El nombre que se ve en pantalla; el de «mock» por dentro es la IA de prueba. */
export const nombreProveedor = (p: string) => PROVEEDORES_GUIA.find((x) => x.provider === p)?.nombre ?? (p === "mock" ? "IA de prueba" : p === "openai" ? "OpenAI" : p === "anthropic" ? "Claude" : p);

/** Una vista de la cadena de atención al cliente separada en lo que pone la guía (llaves propias) y lo demás. */
export function llavesPropias(vista: ProvidersView) {
  return vista.chain.filter((c) => c.hasOwnKey);
}

/**
 * La cadena que se guarda al agregar una llave desde la guía. Guardar reemplaza TODA la cadena, así que:
 * - los pasos con llave propia siguen primero, con su id y su proveedor y sin mandar la llave (el servidor conserva la guardada);
 * - si el proveedor ya tenía llave propia, la nueva la reemplaza en su mismo lugar;
 * - los pasos sin llave propia (la gratuita de la plataforma) quedan al final, de respaldo, y se recortan primero si no caben;
 * - nunca pasa de MAX_LLAVES.
 */
export function armarCadena(vista: ProvidersView, nueva: { provider: Provider; model: string; apiKey: string }): ChainStepInput[] {
  const propias: ChainStepInput[] = llavesPropias(vista).map((c) => ({ ...(c.id ? { id: c.id } : {}), provider: c.provider, model: c.model }));
  const reemplazo = propias.findIndex((c) => c.provider === nueva.provider);
  if (reemplazo >= 0) propias[reemplazo] = { ...propias[reemplazo], model: nueva.model, apiKey: nueva.apiKey };
  else propias.push({ provider: nueva.provider, model: nueva.model, apiKey: nueva.apiKey });
  const respaldo: ChainStepInput[] = vista.chain.filter((c) => !c.hasOwnKey && c.provider !== nueva.provider).map((c) => ({ ...(c.id ? { id: c.id } : {}), provider: c.provider, model: c.model }));
  return [...propias, ...respaldo].slice(0, MAX_LLAVES);
}

/** Volver a «IA incluida»: la cadena gratuita de la plataforma, sin ninguna llave propia. */
export function cadenaIncluida(vista: ProvidersView): ChainStepInput[] {
  return PROVEEDORES_GUIA.map((g) => {
    const info = vista.catalog.find((c) => c.provider === g.provider);
    return { provider: g.provider, model: info?.models[0] ?? "" };
  }).filter((c) => c.model);
}

/** Lo que se le dice a la persona cuando «Probar» falla; el tope de 5 por minuto tiene su propio mensaje. */
export function mensajeDePrueba(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) return "Probaste varias veces seguidas. Espera un minuto y vuelve a probar.";
  if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return "No tienes permiso para probar llaves.";
  return e instanceof Error && e.message ? e.message : "No se pudo probar. Revisa tu conexión y vuelve a intentar.";
}

/** Lo que se le dice cuando el proveedor rechaza la llave (el servidor ya devuelve el motivo; esto lo vuelve sencillo). */
export function motivoSencillo(motivo?: string): string {
  if (!motivo) return "El proveedor no respondió. Revisa que copiaste la llave completa.";
  if (/inv[aá]lid|unauthor|401|403|incorrect|api key/i.test(motivo)) return "La llave no sirve. Revisa que la copiaste completa, sin espacios.";
  if (/quota|limit|429|cuota|agot/i.test(motivo)) return "Esta llave ya gastó su cuota gratuita de hoy. Prueba con otra o espera a mañana.";
  return motivo;
}
