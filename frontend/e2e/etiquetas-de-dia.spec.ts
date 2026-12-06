import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Las etiquetas de día («Jueves 3 de diciembre», «Hoy») se quedan pegadas arriba al desplazarse, pero nunca se pisan:
 * la del día siguiente empuja a la anterior, como en WhatsApp. La API de mensajes se simula para tener varios días de chat.
 */
const base = { conversationId: "x", senderUserId: null, mediaUrl: null, payload: null, templateName: null, error: null, aiModel: null, reactions: [], attachment: null };
const DIA_MS = 86_400_000;
/** Mediodía de hoy, para que sumar minutos no cambie de día. */
const MEDIODIA = (() => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return d.getTime();
})();
const mensaje = (id: string, i: number, createdAt: Date) => ({
  ...base,
  id,
  direction: i % 2 ? "OUTBOUND" : "INBOUND",
  senderType: i % 2 ? "USER" : "CONTACT",
  senderUserId: i % 2 ? "u1" : null,
  senderName: i % 2 ? "Laura Martínez" : null,
  type: "TEXT",
  body: `Mensaje ${id.replace("d", "").replace("-", "-")}`,
  status: i % 2 ? "SENT" : "RECEIVED",
  createdAt: createdAt.toISOString(),
});
/** Justo antes y justo después de la medianoche (hora local): el día se corta ahí aunque pasen 20 minutos, y un corte por hora UTC lo movería. */
const ANTES_DE_MEDIANOCHE = (() => {
  const d = new Date(MEDIODIA - DIA_MS);
  d.setHours(23, 50, 0, 0);
  return d;
})();
const DESPUES_DE_MEDIANOCHE = (() => {
  const d = new Date(MEDIODIA);
  d.setHours(0, 10, 0, 0);
  return d;
})();
// Cuatro días (de hace tres a hoy), 12 mensajes cada uno más dos a medianoche: sobra para desplazarse en cualquier pantalla.
const MENSAJES = [
  ...[3, 2, 1, 0].flatMap((atras) => Array.from({ length: 12 }, (_, i) => mensaje(`d${atras}-${i}`, i, new Date(MEDIODIA - atras * DIA_MS + i * 60_000)))),
  mensaje("d1-noche", 1, ANTES_DE_MEDIANOCHE),
  mensaje("d0-madrugada", 0, DESPUES_DE_MEDIANOCHE),
].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

async function abrirChat(page: Page) {
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: MENSAJES }) : route.fallback()));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
  await expect(page.locator("div.chat-pattern").getByText("Mensaje 0-11").first()).toBeVisible();
}

test.describe("Etiquetas de día al desplazarse", () => {
  test("hay una etiqueta por día y la de hoy dice «Hoy»", async ({ app }) => {
    await abrirChat(app);
    await expect(app.locator("[data-dia]")).toHaveCount(4);
    await expect(app.locator("[data-dia] > div.sticky")).toHaveCount(4);
    await expect(app.locator("[data-dia]").last().locator("div.sticky")).toHaveText("Hoy");
  });

  test("al desplazarse por todo el chat, dos etiquetas nunca se pisan y cada una se queda dentro de su día", async ({ app }) => {
    await abrirChat(app);
    const lista = app.locator("div.chat-pattern");
    const total = await lista.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(total).toBeGreaterThan(300);
    let vistasJuntas = 0;
    let pegadas = 0;
    const fueraDeSuDia: number[] = [];
    for (let y = 0; y <= total; y += 120) {
      await lista.evaluate((el, top) => el.scrollTo({ top }), y);
      // Se miden las etiquetas directamente (sin depender de cómo se agrupen los días): así la prueba también sirve para ver el defecto.
      const medidas = await app.locator("div.chat-pattern div.sticky.top-0").evaluateAll((etiquetas) =>
        etiquetas.map((e) => {
          const r = e.getBoundingClientRect();
          const dia = e.closest("[data-dia]")?.getBoundingClientRect();
          return { arriba: r.top, abajo: r.bottom, diaArriba: dia?.top ?? null, diaAbajo: dia?.bottom ?? null };
        }),
      );
      expect(medidas).toHaveLength(4);
      // Las etiquetas que se ven (dentro de la lista) no se solapan entre sí.
      const cajaLista = await lista.boundingBox();
      const visibles = medidas.filter((m) => m.abajo > cajaLista!.y && m.arriba < cajaLista!.y + cajaLista!.height);
      if (visibles.length > 1) vistasJuntas++;
      for (let a = 0; a < visibles.length; a++) {
        for (let b = a + 1; b < visibles.length; b++) {
          const solape = Math.min(visibles[a]!.abajo, visibles[b]!.abajo) - Math.max(visibles[a]!.arriba, visibles[b]!.arriba);
          expect(solape, `etiquetas ${a} y ${b} pisadas al desplazar a ${y}px`).toBeLessThanOrEqual(0.5);
        }
      }
      // Pegada arriba: el día que cubre el borde de arriba de la lista (y aún tiene sitio debajo) tiene su etiqueta a la vista, pegada ahí.
      // Sin «sticky» esa etiqueta ya habría subido con el contenido y quedaría fuera de la pantalla.
      const queCubre = medidas.find((m) => m.diaArriba !== null && m.diaAbajo !== null && m.diaArriba <= cajaLista!.y && m.diaAbajo >= cajaLista!.y + 80);
      if (queCubre) {
        pegadas++;
        expect(queCubre.arriba, `la etiqueta del día que se lee no está pegada arriba al desplazar a ${y}px`).toBeGreaterThanOrEqual(cajaLista!.y - 1);
        expect(queCubre.arriba).toBeLessThanOrEqual(cajaLista!.y + 40);
      }
      // Cada etiqueta queda dentro de la caja de su día.
      for (const m of medidas) {
        if (m.diaArriba === null || m.diaAbajo === null || m.arriba < m.diaArriba - 0.5 || m.abajo > m.diaAbajo + 0.5) fueraDeSuDia.push(y);
      }
    }
    expect(fueraDeSuDia, "posiciones de desplazamiento con una etiqueta fuera del bloque de su día").toEqual([]);
    // La prueba de verdad pasó por momentos con dos días a la vista (si no, no demostraría nada).
    expect(vistasJuntas).toBeGreaterThan(0);
    expect(pegadas, "la prueba nunca llegó a mitad de un día").toBeGreaterThan(3);
  });
});
