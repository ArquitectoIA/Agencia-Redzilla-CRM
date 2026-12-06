import { expect, test } from "@playwright/test";
import { enlaceDeMapa, interpretarCoordenadas, motivoDeFalloDeGps, textoDeCoordenadas, ubicacionParaEnviar } from "../src/features/inbox/lib/ubicacion";

/** Reglas puras de «Enviar ubicación»: leer las coordenadas que se pegan, el enlace del mapa y el armado del envío. No abre el navegador. */
test.describe("Leer las coordenadas que se pegan", () => {
  test("lo que copia Google Maps con clic derecho: «latitud, longitud»", () => {
    expect(interpretarCoordenadas("4.6533, -74.0836")).toEqual({ latitude: 4.6533, longitude: -74.0836 });
    expect(interpretarCoordenadas("4.653312,-74.083612")).toEqual({ latitude: 4.653312, longitude: -74.083612 });
  });

  test("separadas por espacio o con espacios de más", () => {
    expect(interpretarCoordenadas("  4.65   -74.08  ")).toEqual({ latitude: 4.65, longitude: -74.08 });
  });

  test("con coma decimal (teclado en español), separadas por punto y coma", () => {
    expect(interpretarCoordenadas("4,6533; -74,0836")).toEqual({ latitude: 4.6533, longitude: -74.0836 });
  });

  test("enteras y con el cero", () => {
    expect(interpretarCoordenadas("0, 0")).toEqual({ latitude: 0, longitude: 0 });
    expect(interpretarCoordenadas("5 -74")).toEqual({ latitude: 5, longitude: -74 });
  });

  test("un enlace de Google Maps trae las coordenadas después de la arroba", () => {
    expect(interpretarCoordenadas("https://www.google.com/maps/place/Oficina/@4.6533,-74.0836,17z/data=!3m1")).toEqual({ latitude: 4.6533, longitude: -74.0836 });
  });

  test("un enlace con ?q= o ?ll= también", () => {
    expect(interpretarCoordenadas("https://www.google.com/maps?q=4.6533,-74.0836")).toEqual({ latitude: 4.6533, longitude: -74.0836 });
    expect(interpretarCoordenadas("https://maps.google.com/?ll=4.65,-74.08&z=15")).toEqual({ latitude: 4.65, longitude: -74.08 });
  });

  test("fuera del mapa o sin sentido: nada", () => {
    for (const malo of ["", "   ", "hola", "91, 10", "-91, 10", "10, 181", "10, -181", "4.65", "4.65, ", "1, 2, 3", "a, b", "4.65, -74.08 abc", "NaN, 1"]) {
      expect(interpretarCoordenadas(malo), `«${malo}»`).toBeNull();
    }
  });

  test("dos números pegados sin separador no se parten en dos", () => {
    expect(interpretarCoordenadas("12")).toBeNull();
    expect(interpretarCoordenadas("45 -74")).toEqual({ latitude: 45, longitude: -74 });
  });

  test("miles de espacios sin segundo número se rechazan al instante", () => {
    const t0 = Date.now();
    expect(interpretarCoordenadas(`4.65${" ".repeat(50_000)}x`)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(500);
  });

  test("los extremos del mapa valen", () => {
    expect(interpretarCoordenadas("90, 180")).toEqual({ latitude: 90, longitude: 180 });
    expect(interpretarCoordenadas("-90, -180")).toEqual({ latitude: -90, longitude: -180 });
  });
});

test.describe("El enlace del mapa y los errores del GPS", () => {
  test("el enlace abre Google Maps en esa posición", () => {
    expect(enlaceDeMapa({ latitude: 4.6533, longitude: -74.0836 })).toBe("https://www.google.com/maps?q=4.6533,-74.0836");
  });

  test("un número muy pequeño no sale en notación científica", () => {
    expect(enlaceDeMapa({ latitude: 0.0000001, longitude: 5 })).toBe("https://www.google.com/maps?q=0.0000001,5");
  });

  test("las coordenadas de un lugar guardado se escriben de forma que se vuelvan a leer, también las muy pequeñas", () => {
    expect(textoDeCoordenadas({ latitude: 4.6533, longitude: -74.0836 })).toBe("4.6533, -74.0836");
    expect(textoDeCoordenadas({ latitude: 0.0000001, longitude: 0 })).toBe("0.0000001, 0");
    const ida = textoDeCoordenadas({ latitude: 0.0000001, longitude: -0.0000005 });
    expect(interpretarCoordenadas(ida)).toEqual({ latitude: 0.0000001, longitude: -0.0000005 });
  });

  test("cada fallo del GPS se explica en palabras simples", () => {
    expect(motivoDeFalloDeGps(1)).toMatch(/permiso/i);
    expect(motivoDeFalloDeGps(2)).toMatch(/no pudo|no se pudo|no encontr/i);
    expect(motivoDeFalloDeGps(3)).toMatch(/tard/i);
    expect(motivoDeFalloDeGps(undefined)).not.toBe("");
    expect(motivoDeFalloDeGps(99)).not.toBe("");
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
