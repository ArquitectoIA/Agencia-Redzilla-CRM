import { expect, test } from "@playwright/test";
import { enlaceDeMapa, motivoDeFalloDeGps, ubicacionParaEnviar } from "../src/features/inbox/lib/ubicacion";

/** Reglas puras de «Enviar ubicación»: el enlace del mapa y el armado del envío. No abre el navegador. */
test.describe("El enlace del mapa", () => {
  test("abre Google Maps en esa posición", () => {
    expect(enlaceDeMapa({ latitude: 4.6533, longitude: -74.0836 })).toBe("https://www.google.com/maps?q=4.6533,-74.0836");
  });

  test("un número muy pequeño no sale en notación científica", () => {
    expect(enlaceDeMapa({ latitude: 0.0000001, longitude: 5 })).toBe("https://www.google.com/maps?q=0.0000001,5");
  });

  test("el cero y los negativos se escriben normales", () => {
    expect(enlaceDeMapa({ latitude: 0, longitude: -74 })).toBe("https://www.google.com/maps?q=0,-74");
  });
});

test.describe("Los errores del GPS", () => {
  test("cada fallo se explica en palabras simples y manda a los otros caminos", () => {
    expect(motivoDeFalloDeGps(1)).toMatch(/permiso/i);
    expect(motivoDeFalloDeGps(2)).toMatch(/no se pudo/i);
    expect(motivoDeFalloDeGps(3)).toMatch(/tard/i);
    for (const codigo of [1, 2, 3, undefined, 99]) expect(motivoDeFalloDeGps(codigo)).toMatch(/Lugar nuevo|Lugares guardados/);
  });
});

test.describe("Armar el envío", () => {
  test("lleva las coordenadas y, si se escribieron, el nombre y la dirección sin espacios de más", () => {
    expect(ubicacionParaEnviar({ latitude: 4.65, longitude: -74.08 }, "  Oficina  ", " Calle 1 # 2-3 ")).toEqual({ latitude: 4.65, longitude: -74.08, name: "Oficina", address: "Calle 1 # 2-3" });
  });

  test("sin nombre ni dirección van solo las coordenadas", () => {
    expect(ubicacionParaEnviar({ latitude: 0, longitude: 0 }, "  ", "")).toEqual({ latitude: 0, longitude: 0 });
  });
});
