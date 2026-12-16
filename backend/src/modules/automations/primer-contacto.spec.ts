import { plantillasDeArranque } from './primer-contacto.js';
import type { AutomationGraph, AutomationNode } from './automation.types.js';

const pos = { x: 0, y: 0 };
const inicio: AutomationNode = { id: 't', position: pos, data: { kind: 'trigger' } };
const plantilla = (id: string, name = id): AutomationNode => ({ id, position: pos, data: { kind: 'action', action: 'send_template', templateName: name, templateLanguage: 'es' } });
const texto = (id: string): AutomationNode => ({ id, position: pos, data: { kind: 'action', action: 'send_message', text: 'hola' } });
const nota = (id: string): AutomationNode => ({ id, position: pos, data: { kind: 'action', action: 'internal_note', text: 'x' } });
const condicion = (id: string): AutomationNode => ({ id, position: pos, data: { kind: 'condition', field: 'has_tag', value: 'VIP' } });
const linea = (source: string, target: string, sourceHandle?: string) => ({ id: `${source}-${target}`, source, target, sourceHandle });
const grafo = (nodes: AutomationNode[], edges: AutomationGraph['edges']): AutomationGraph => ({ nodes: [inicio, ...nodes], edges });

describe('plantillasDeArranque: flujos que le pueden escribir primero a quien nunca escribió', () => {
  it('plantilla como primer mensaje, aunque antes haya pasos internos y después texto', () => {
    const g = grafo([nota('n'), plantilla('p', 'saludo'), texto('x')], [linea('t', 'n'), linea('n', 'p'), linea('p', 'x')]);
    expect(plantillasDeArranque(g)).toEqual([{ name: 'saludo', language: 'es' }]);
  });

  it('texto libre antes de la plantilla: no sirve', () => {
    const g = grafo([texto('x'), plantilla('p')], [linea('t', 'x'), linea('x', 'p')]);
    expect(plantillasDeArranque(g)).toBeNull();
  });

  it('sin ninguna plantilla: no sirve', () => {
    expect(plantillasDeArranque(grafo([nota('n')], [linea('t', 'n')]))).toBeNull();
    expect(plantillasDeArranque(grafo([], []))).toBeNull();
    expect(plantillasDeArranque({ nodes: [], edges: [] })).toBeNull();
  });

  it('en una condición se miran las dos ramas: si una empieza con texto, no sirve', () => {
    const g = grafo([condicion('c'), plantilla('p'), texto('x')], [linea('t', 'c'), linea('c', 'p', 'yes'), linea('c', 'x', 'no')]);
    expect(plantillasDeArranque(g)).toBeNull();
  });

  it('dos ramas con plantilla: devuelve las dos', () => {
    const g = grafo([condicion('c'), plantilla('p'), plantilla('q')], [linea('t', 'c'), linea('c', 'p', 'yes'), linea('c', 'q', 'no')]);
    expect(plantillasDeArranque(g)?.map((t) => t.name).sort()).toEqual(['p', 'q']);
  });

  it('igual que el motor, de un paso solo sigue la primera línea', () => {
    const g = grafo([plantilla('p'), texto('x')], [linea('t', 'p'), linea('t', 'x')]);
    expect(plantillasDeArranque(g)?.map((t) => t.name)).toEqual(['p']);
  });

  it('una espera antes de la plantilla: no sirve, porque no saldría al momento', () => {
    const espera: AutomationNode = { id: 'w', position: pos, data: { kind: 'wait', minutes: 1440 } };
    expect(plantillasDeArranque(grafo([espera, plantilla('p')], [linea('t', 'w'), linea('w', 'p')]))).toBeNull();
  });

  it('una rama que termina sin plantilla (o sin conectar): no sirve', () => {
    const conNota = grafo([condicion('c'), plantilla('p'), nota('n')], [linea('t', 'c'), linea('c', 'p', 'yes'), linea('c', 'n', 'no')]);
    expect(plantillasDeArranque(conNota)).toBeNull();
    expect(plantillasDeArranque(grafo([condicion('c'), plantilla('p')], [linea('t', 'c'), linea('c', 'p', 'yes')]))).toBeNull();
  });

  it('dos ramas que se juntan en la misma plantilla: sirve', () => {
    const g = grafo([condicion('c'), nota('a'), nota('b'), plantilla('p')], [linea('t', 'c'), linea('c', 'a', 'yes'), linea('c', 'b', 'no'), linea('a', 'p'), linea('b', 'p')]);
    expect(plantillasDeArranque(g)?.map((t) => t.name)).toEqual(['p']);
  });

  it('un flujo en círculo no se queda pegado', () => {
    const g = grafo([nota('a'), nota('b')], [linea('t', 'a'), linea('a', 'b'), linea('b', 'a')]);
    expect(plantillasDeArranque(g)).toBeNull();
  });

  it('una pregunta con botones antes de la plantilla: no sirve, porque los botones exigen la ventana de 24 h abierta (E2)', () => {
    const pregunta: AutomationNode = { id: 'q', position: pos, data: { kind: 'question', text: '¿Quieres info?', buttons: [{ id: 'b1', title: 'Sí' }], field: 'interes', timeoutMinutes: 60 } };
    expect(plantillasDeArranque(grafo([pregunta, plantilla('p')], [linea('t', 'q'), linea('q', 'p', 'btn:b1'), linea('q', 'p', 'timeout')]))).toBeNull();
  });

  it('una pregunta justo después de la plantilla no cambia nada: la revisión se detiene en la plantilla y la pregunta, sin ventana, sigue por «no respondió»', () => {
    const pregunta: AutomationNode = { id: 'q', position: pos, data: { kind: 'question', text: '¿Quieres info?', buttons: [{ id: 'b1', title: 'Sí' }], field: 'interes', timeoutMinutes: 60 } };
    expect(plantillasDeArranque(grafo([plantilla('p', 'saludo'), pregunta], [linea('t', 'p'), linea('p', 'q')]))).toEqual([{ name: 'saludo', language: 'es' }]);
  });
});
