import { expect, test } from "@playwright/test";
import { revisarArchivo, ACEPTA_ARCHIVOS, normalizarArchivo, tamanoLegible } from "../src/features/inbox/lib/archivos";

/** P1-6 (adjuntar archivos): qué archivos se aceptan antes de enviarlos y cómo se muestra su tamaño. Sin navegador. */
const MB = 1024 * 1024;
const archivo = (type: string, size: number, name = "a") => ({ type, size, name });

test.describe("Qué archivos se aceptan", () => {
  test("imágenes JPG y PNG, video MP4, audio y documentos de oficina", () => {
    expect(revisarArchivo(archivo("image/jpeg", 1000))).toEqual({ ok: true, clase: "IMAGE" });
    expect(revisarArchivo(archivo("image/png", 1000))).toEqual({ ok: true, clase: "IMAGE" });
    expect(revisarArchivo(archivo("video/mp4", 1000))).toEqual({ ok: true, clase: "VIDEO" });
    expect(revisarArchivo(archivo("audio/ogg", 1000))).toEqual({ ok: true, clase: "AUDIO" });
    expect(revisarArchivo(archivo("application/pdf", 1000))).toEqual({ ok: true, clase: "DOCUMENT" });
  });
  test("rechaza los tipos que WhatsApp no acepta o que podrían ejecutarse, y dice por qué", () => {
    for (const t of ["image/svg+xml", "text/html", "image/gif", "application/x-msdownload", ""]) {
      const r = revisarArchivo(archivo(t, 1000, "x"));
      expect(r.ok, t).toBe(false);
      expect(r.ok ? "" : r.motivo).toContain("no se puede enviar");
    }
  });
  test("el límite sale de la clase: imagen 5 MB, audio y video 16 MB, documento 100 MB", () => {
    expect(revisarArchivo(archivo("image/png", 5 * MB)).ok).toBe(true);
    const imagen = revisarArchivo(archivo("image/png", 5 * MB + 1));
    expect(imagen.ok).toBe(false);
    expect(imagen.ok ? "" : imagen.motivo).toContain("5 MB");
    expect(revisarArchivo(archivo("video/mp4", 16 * MB)).ok).toBe(true);
    expect(revisarArchivo(archivo("video/mp4", 16 * MB + 1)).ok).toBe(false);
    expect(revisarArchivo(archivo("application/pdf", 100 * MB)).ok).toBe(true);
    expect(revisarArchivo(archivo("application/pdf", 100 * MB + 1)).ok).toBe(false);
  });
  test("un archivo vacío no se envía", () => {
    const r = revisarArchivo(archivo("image/png", 0, "vacia.png"));
    expect(r.ok).toBe(false);
    expect(r.ok ? "" : r.motivo).toContain("vacío");
  });
  test("el selector de archivos ofrece solo lo que se acepta", () => {
    expect(ACEPTA_ARCHIVOS).toContain("image/jpeg");
    expect(ACEPTA_ARCHIVOS).toContain("application/pdf");
    expect(ACEPTA_ARCHIVOS).not.toContain("svg");
  });
});

test.describe("Los .csv de Windows", () => {
  test("un .csv con el tipo de Excel, o sin tipo, se corrige a CSV; lo demás no se toca", () => {
    const csv = (type: string, name = "ventas.csv") => normalizarArchivo(new File(["a,b"], name, { type }));
    expect(csv("application/vnd.ms-excel").type).toBe("text/csv");
    expect(csv("").type).toBe("text/csv");
    expect(csv("text/csv").type).toBe("text/csv");
    expect(csv("application/vnd.ms-excel", "VENTAS.CSV").type).toBe("text/csv");
    // Un Excel de verdad no se vuelve CSV.
    expect(csv("application/vnd.ms-excel", "ventas.xls").type).toBe("application/vnd.ms-excel");
    expect(csv("image/png", "foto.png").type).toBe("image/png");
  });
  test("el .csv corregido se acepta como documento", () => {
    expect(revisarArchivo(normalizarArchivo(new File(["a,b"], "ventas.csv", { type: "application/vnd.ms-excel" })))).toEqual({ ok: true, clase: "DOCUMENT" });
  });
});

test.describe("Tamaño legible", () => {
  test("bytes, KB y MB", () => {
    expect(tamanoLegible(512)).toBe("512 B");
    expect(tamanoLegible(2048)).toBe("2 KB");
    expect(tamanoLegible(1.5 * MB)).toBe("1,5 MB");
    expect(tamanoLegible(10 * MB)).toBe("10 MB");
  });
});
