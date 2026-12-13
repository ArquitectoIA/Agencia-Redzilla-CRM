import { expect, test } from "@playwright/test";
import { sigueALaRacha } from "../src/features/inbox/lib/racha";

/** La punta de la burbuja sale solo en el primer mensaje de una racha del mismo autor. No abre el navegador: prueba la lógica. */
const msg = (extra: Record<string, unknown> = {}) => ({ type: "TEXT", direction: "OUTBOUND", senderType: "USER", senderUserId: "u1", ...extra });

test.describe("Racha de burbujas", () => {
  test("el primer mensaje no sigue a nadie: lleva punta", () => {
    expect(sigueALaRacha(undefined, msg())).toBe(false);
  });
  test("varios seguidos del mismo autor: solo el primero lleva punta", () => {
    expect(sigueALaRacha(msg(), msg())).toBe(true);
  });
  test("si habla el cliente y luego el equipo (o al revés), la punta vuelve", () => {
    const cliente = msg({ direction: "INBOUND", senderType: "CONTACT", senderUserId: null });
    expect(sigueALaRacha(cliente, msg())).toBe(false);
    expect(sigueALaRacha(msg(), cliente)).toBe(false);
    expect(sigueALaRacha(cliente, cliente)).toBe(true);
  });
  test("cambia la punta al cambiar de asesor o pasar de un asesor a la IA", () => {
    expect(sigueALaRacha(msg(), msg({ senderUserId: "u2" }))).toBe(false);
    expect(sigueALaRacha(msg(), msg({ senderType: "AI", senderUserId: null }))).toBe(false);
  });
  test("una nota en medio corta la racha", () => {
    expect(sigueALaRacha(msg({ type: "NOTE" }), msg())).toBe(false);
    expect(sigueALaRacha(msg(), msg({ type: "NOTE" }))).toBe(false);
  });
});
