import { expect, test } from "@playwright/test";
import { archivoDeGrabacion, elegirFormatoDeGrabacion, motivoSinMicrofono, tiempoLegible } from "../src/features/inbox/lib/grabacion";

/** Piezas pequeñas de la grabación de notas de voz (sin navegador). */
test.describe("Formato de grabación", () => {
  test("elige el mejor formato que el navegador sepa grabar, y ninguno si no sabe ninguno", () => {
    expect(elegirFormatoDeGrabacion(() => true)).toBe("audio/webm;codecs=opus");
    expect(elegirFormatoDeGrabacion((t) => t === "audio/ogg;codecs=opus")).toBe("audio/ogg;codecs=opus");
    expect(elegirFormatoDeGrabacion((t) => t === "audio/mp4")).toBe("audio/mp4");
    expect(elegirFormatoDeGrabacion(() => false)).toBeUndefined();
  });

  test("el archivo lleva su tipo y una extensión que corresponde", () => {
    const partes = [new Blob([new Uint8Array(10)])];
    expect(archivoDeGrabacion(partes, "audio/webm;codecs=opus")).toMatchObject({ name: "nota-de-voz.webm", type: "audio/webm;codecs=opus" });
    expect(archivoDeGrabacion(partes, "audio/ogg;codecs=opus").name).toBe("nota-de-voz.ogg");
    expect(archivoDeGrabacion(partes, "audio/mp4").name).toBe("nota-de-voz.m4a");
    expect(archivoDeGrabacion(partes, "").name).toBe("nota-de-voz.webm");
  });
});

test.describe("Contador y avisos", () => {
  test("el tiempo se muestra en minutos y segundos", () => {
    expect(tiempoLegible(0)).toBe("0:00");
    expect(tiempoLegible(7_400)).toBe("0:07");
    expect(tiempoLegible(155_000)).toBe("2:35");
    expect(tiempoLegible(300_000)).toBe("5:00");
    expect(tiempoLegible(-5)).toBe("0:00");
  });

  test("cada motivo de fallo del micrófono tiene su explicación", () => {
    expect(motivoSinMicrofono({ name: "NotAllowedError" })).toMatch(/no diste permiso/);
    expect(motivoSinMicrofono({ name: "NotFoundError" })).toMatch(/ningún micrófono/);
    expect(motivoSinMicrofono({ name: "NotReadableError" })).toMatch(/ocupado/);
    expect(motivoSinMicrofono(new Error("otra cosa"))).toMatch(/No se pudo empezar a grabar/);
    expect(motivoSinMicrofono(null)).toMatch(/No se pudo empezar a grabar/);
  });
});
