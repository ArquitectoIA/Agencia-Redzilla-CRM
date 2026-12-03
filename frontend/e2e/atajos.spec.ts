import { expect, test } from "@playwright/test";
import { atajoDeTecla, chatVecino, ATAJOS } from "../src/features/inbox/lib/atajos";

/** P2-4 (atajos de teclado): qué hace cada tecla y a qué chat se salta. Sin navegador: solo lógica. */
const tecla = (key: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; escribiendo: boolean }> = {}) =>
  atajoDeTecla({ key, ctrlKey: false, metaKey: false, altKey: false, escribiendo: false, ...extra });

test.describe("Qué hace cada tecla", () => {
  test("j y k mueven entre chats, e archiva, / busca y ? muestra la ayuda", () => {
    expect(tecla("j")).toBe("siguiente");
    expect(tecla("k")).toBe("anterior");
    expect(tecla("e")).toBe("archivar");
    expect(tecla("/")).toBe("buscar");
    expect(tecla("?")).toBe("ayuda");
  });
  test("no actúa mientras se escribe en un campo", () => {
    for (const k of ["j", "k", "e", "/", "?"]) expect(tecla(k, { escribiendo: true })).toBeNull();
  });
  test("no pisa los atajos del navegador (Ctrl, Cmd, Alt)", () => {
    expect(tecla("e", { ctrlKey: true })).toBeNull();
    expect(tecla("j", { metaKey: true })).toBeNull();
    expect(tecla("k", { altKey: true })).toBeNull();
  });
  test("otras teclas no hacen nada y la ayuda lista cada atajo", () => {
    expect(tecla("x")).toBeNull();
    expect(ATAJOS.map((a) => a.accion).sort()).toEqual(["anterior", "archivar", "ayuda", "buscar", "siguiente"]);
  });
});

test.describe("A qué chat se salta", () => {
  const ids = ["a", "b", "c"];
  test("avanza y retrocede", () => {
    expect(chatVecino(ids, "b", 1)).toBe("c");
    expect(chatVecino(ids, "b", -1)).toBe("a");
  });
  test("en los extremos se queda donde está", () => {
    expect(chatVecino(ids, "c", 1)).toBe("c");
    expect(chatVecino(ids, "a", -1)).toBe("a");
  });
  test("sin chat abierto, entra al primero; sin chats, a ninguno", () => {
    expect(chatVecino(ids, undefined, 1)).toBe("a");
    expect(chatVecino(ids, "zzz", -1)).toBe("a");
    expect(chatVecino([], undefined, 1)).toBeNull();
  });
});
