import { expect, test } from "@playwright/test";
import { aplicarEnLote, resumenDelLote } from "../src/features/inbox/lib/lote";

/**
 * P2-4 (acciones en lote): aplicar una acción a varios chats a la vez sin que un fallo detenga a los demás, y decir
 * claro qué se logró. Estas pruebas no abren el navegador: comprueban solo la lógica.
 */
test.describe("Aplicar una acción a varios chats", () => {
  test("la aplica a cada chat una vez y dice cuáles salieron bien", async () => {
    const vistos: string[] = [];
    const r = await aplicarEnLote(["a", "b", "c"], async (id) => {
      vistos.push(id);
    });
    expect(vistos.sort()).toEqual(["a", "b", "c"]);
    expect(r).toEqual({ hechos: ["a", "b", "c"], fallidos: [] });
  });

  test("un chat que falla no detiene a los demás y queda anotado con su motivo", async () => {
    const r = await aplicarEnLote(["a", "b", "c"], async (id) => {
      if (id === "b") throw new Error("No tienes permiso");
    });
    expect(r.hechos).toEqual(["a", "c"]);
    expect(r.fallidos).toEqual([{ id: "b", motivo: "No tienes permiso" }]);
  });

  test("no manda más de 4 a la vez, para no saturar al servidor", async () => {
    let activos = 0;
    let maximo = 0;
    await aplicarEnLote(Array.from({ length: 12 }, (_, i) => String(i)), async () => {
      activos++;
      maximo = Math.max(maximo, activos);
      await new Promise((r) => setTimeout(r, 5));
      activos--;
    });
    expect(maximo).toBeLessThanOrEqual(4);
    expect(maximo).toBeGreaterThan(1);
  });

  test("no repite chats repetidos y una lista vacía no hace nada", async () => {
    const vistos: string[] = [];
    await aplicarEnLote(["a", "a", "b"], async (id) => {
      vistos.push(id);
    });
    expect(vistos.sort()).toEqual(["a", "b"]);
    expect(await aplicarEnLote([], async () => {})).toEqual({ hechos: [], fallidos: [] });
  });
});

test.describe("Cómo se cuenta el resultado", () => {
  test("todo bien: dice la acción en plural o singular", () => {
    expect(resumenDelLote("archivaste", { hechos: ["a"], fallidos: [] })).toEqual({ tipo: "ok", texto: "Archivaste 1 chat" });
    expect(resumenDelLote("archivaste", { hechos: ["a", "b", "c"], fallidos: [] })).toEqual({ tipo: "ok", texto: "Archivaste 3 chats" });
  });

  test("con fallos: dice cuántos salieron de cuántos y el motivo del primero", () => {
    const r = resumenDelLote("resolviste", { hechos: ["a", "b"], fallidos: [{ id: "c", motivo: "Sin permiso" }] });
    expect(r.tipo).toBe("parcial");
    expect(r.texto).toBe("Resolviste 2 de 3 chats");
    expect(r.detalle).toBe("1 no se pudo: Sin permiso");
  });

  test("si todo falla, es un error y no dice que se hizo algo", () => {
    const r = resumenDelLote("archivaste", { hechos: [], fallidos: [{ id: "a", motivo: "Sin red" }] });
    expect(r).toEqual({ tipo: "error", texto: "No se pudo: Sin red", detalle: undefined });
  });
});
