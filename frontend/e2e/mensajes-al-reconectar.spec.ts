import type { WebSocketRoute } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Si la conexión en vivo se cae y vuelve, los mensajes que llegaron en ese rato aparecen en el chat abierto sin cambiar de chat.
 * Necesita que la web hable con el servidor de prueba en vivo: arrancarla con NEXT_PUBLIC_SOCKET_URL apuntando a la API de la prueba.
 */
test.describe("Mensajes al reconectar", () => {
  test.setTimeout(60_000);
  test.skip(!process.env.NEXT_PUBLIC_SOCKET_URL, "falta NEXT_PUBLIC_SOCKET_URL: sin conexión en vivo no hay nada que reconectar");

  test("un mensaje que llegó con la conexión caída aparece al volver, sin cambiar de chat", async ({ app }) => {
    const TEXTO = "Mensaje llegado sin conexión";
    let pedidos = 0;
    // La conexión en vivo pasa por aquí para poder cortarla a propósito.
    let conexion: WebSocketRoute | null = null;
    await app.routeWebSocket(/socket\.io/, (ws) => {
      ws.connectToServer();
      conexion = ws;
    });
    // Desde la segunda vez que la pantalla pide los mensajes, el servidor «trae» uno más: el que se perdió con la conexión caída.
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      pedidos += 1;
      const res = await route.fetch();
      const lista = (await res.json()) as Record<string, unknown>[];
      if (pedidos < 2 || lista.length === 0) return route.fulfill({ response: res, json: lista });
      const ultimo = lista[lista.length - 1]!;
      const nuevo = { ...ultimo, id: "mensaje-perdido-e2e", body: TEXTO, direction: "INBOUND", senderType: "CONTACT", type: "TEXT", attachment: null, createdAt: new Date().toISOString() };
      return route.fulfill({ response: res, json: [...lista, nuevo] });
    });

    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    await expect(app.locator('header a[href^="/contactos/"]')).toBeVisible();
    await expect(app.getByText(TEXTO)).toHaveCount(0);

    // La conexión se cae; la pantalla se reconecta sola.
    await expect.poll(() => conexion !== null).toBe(true);
    await (conexion as WebSocketRoute | null)!.close();

    await expect(app.getByText(TEXTO)).toBeVisible({ timeout: 30_000 });
  });
});
