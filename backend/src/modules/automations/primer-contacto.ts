import type { AutomationGraph } from './automation.types.js';

export type PlantillaDeArranque = { name: string; language?: string };

/**
 * Las plantillas con las que un flujo le escribiría primero, al momento, a la persona; o `null` si no sirve para quien
 * nunca escribió. Sirve solo si **todos** los caminos llegan a una plantilla sin pasar antes por un texto libre (WhatsApp
 * lo rechaza), ni por una espera (no saldría al momento), ni por una pregunta con botones (E2: exige la ventana de 24 h abierta, y quien nunca escribió no la tiene). Recorre el grafo como el motor: de un paso, la primera línea; de
 * una condición, las dos ramas.
 */
export function plantillasDeArranque(graph: AutomationGraph): PlantillaDeArranque[] | null {
  const start = graph.nodes.find((n) => n.data.kind === 'trigger');
  if (!start) return null;
  const salida = (id: string, handle?: string) => graph.edges.find((e) => e.source === id && (handle ? e.sourceHandle === handle : true))?.target;
  const plantillas = new Map<string, PlantillaDeArranque>();
  // Resultado por paso; mientras se está recorriendo vale `false`, así un círculo sin plantilla no sirve.
  const visto = new Map<string, boolean>();
  const llega = (id: string | undefined): boolean => {
    const node = id ? graph.nodes.find((n) => n.id === id) : undefined;
    if (!node) return false;
    const previo = visto.get(node.id);
    if (previo !== undefined) return previo;
    visto.set(node.id, false);
    const data = node.data;
    let sirve: boolean;
    if (data.kind === 'condition') {
      sirve = llega(salida(node.id, 'yes')) && llega(salida(node.id, 'no'));
    } else if (data.kind === 'wait' || data.kind === 'question' || (data.kind === 'action' && data.action === 'send_message' && data.text)) {
      sirve = false;
    } else if (data.kind === 'action' && data.action === 'send_template' && data.templateName) {
      plantillas.set(node.id, { name: data.templateName, language: data.templateLanguage });
      sirve = true;
    } else {
      sirve = llega(salida(node.id));
    }
    visto.set(node.id, sirve);
    return sirve;
  };
  return llega(salida(start.id)) ? [...plantillas.values()] : null;
}
