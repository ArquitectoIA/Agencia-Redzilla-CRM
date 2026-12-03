import { expect, test } from "@playwright/test";
import { plazosDelChat, estaVencido } from "../src/features/inbox/lib/plazos";

/**
 * P2-3: cada chat muestra qué plazo corre (primera respuesta, siguiente respuesta o resolución) y cuál venció.
 * Estas pruebas no abren el navegador: comprueban solo la lógica.
 */
const AHORA = new Date("2026-12-03T12:00:00-05:00");
const en = (minutos: number) => new Date(AHORA.getTime() + minutos * 60_000).toISOString();
const chat = (extra: Record<string, unknown> = {}) => ({ status: "OPEN", slaDueAt: null, firstResponseAt: null, resolutionDueAt: null, ...extra }) as never;

test.describe("Plazos de un chat", () => {
  test("un chat nuevo sin responder corre el plazo de primera respuesta", () => {
    const [p] = plazosDelChat(chat({ slaDueAt: en(4) }), AHORA);
    expect(p).toMatchObject({ tipo: "primera", vencido: false });
    expect(p.texto).toMatch(/^Primera respuesta antes de /);
  });

  test("si ya se respondió antes, corre el plazo de siguiente respuesta", () => {
    const [p] = plazosDelChat(chat({ slaDueAt: en(4), firstResponseAt: en(-600) }), AHORA);
    expect(p).toMatchObject({ tipo: "siguiente", vencido: false });
    expect(p.texto).toMatch(/^Responder antes de /);
  });

  test("al vencer dicen cuál se venció", () => {
    expect(plazosDelChat(chat({ slaDueAt: en(-1) }), AHORA)[0]).toMatchObject({ tipo: "primera", vencido: true, texto: "Primera respuesta vencida" });
    expect(plazosDelChat(chat({ slaDueAt: en(-1), firstResponseAt: en(-600) }), AHORA)[0]).toMatchObject({ tipo: "siguiente", vencido: true, texto: "Siguiente respuesta vencida" });
  });

  test("el plazo de resolución corre aparte y también puede vencer", () => {
    const [a] = plazosDelChat(chat({ resolutionDueAt: en(60) }), AHORA);
    expect(a).toMatchObject({ tipo: "resolucion", vencido: false });
    expect(a.texto).toMatch(/^Resolver antes de /);
    expect(plazosDelChat(chat({ resolutionDueAt: en(-1) }), AHORA)[0]).toMatchObject({ tipo: "resolucion", vencido: true, texto: "Plazo de resolución vencido" });
  });

  test("pueden correr los dos a la vez, el de respuesta primero", () => {
    const plazos = plazosDelChat(chat({ slaDueAt: en(4), resolutionDueAt: en(600) }), AHORA);
    expect(plazos.map((p) => p.tipo)).toEqual(["primera", "resolucion"]);
  });

  test("sin plazos configurados o corriendo, no hay nada que mostrar; un chat resuelto tampoco", () => {
    expect(plazosDelChat(chat(), AHORA)).toEqual([]);
    expect(plazosDelChat(chat({ status: "RESOLVED", slaDueAt: en(-5), resolutionDueAt: en(-5) }), AHORA)).toEqual([]);
  });

  test("«vencido» para la lista: cualquiera de los plazos pasado en un chat abierto", () => {
    expect(estaVencido(chat({ slaDueAt: en(-1) }), AHORA)).toBe(true);
    expect(estaVencido(chat({ resolutionDueAt: en(-1) }), AHORA)).toBe(true);
    expect(estaVencido(chat({ slaDueAt: en(5), resolutionDueAt: en(5) }), AHORA)).toBe(false);
    expect(estaVencido(chat({ status: "BOT", slaDueAt: en(-1) }), AHORA)).toBe(false);
  });
});
