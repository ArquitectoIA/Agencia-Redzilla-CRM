import { expect, test } from "@playwright/test";
import { aIncrustable } from "../src/features/ayuda/lib/video";

/** C5 · Solo se incrustan enlaces de YouTube y Vimeo; todo lo demás se rechaza. */
test.describe("Enlaces de videos de «Aprende»", () => {
  const ID = "dQw4w9WgXcQ";
  for (const url of [`https://www.youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}`, `https://m.youtube.com/watch?v=${ID}&t=5s`, `https://www.youtube.com/embed/${ID}`, `https://www.youtube.com/shorts/${ID}`]) {
    test(`YouTube: ${url}`, () => {
      expect(aIncrustable(url)).toEqual({ proveedor: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${ID}?rel=0&playsinline=1` });
    });
  }
  for (const url of ["https://vimeo.com/76979871", "https://player.vimeo.com/video/76979871", "https://vimeo.com/channels/staffpicks/76979871"]) {
    test(`Vimeo: ${url}`, () => {
      expect(aIncrustable(url)).toEqual({ proveedor: "vimeo", embedUrl: "https://player.vimeo.com/video/76979871?playsinline=1" });
    });
  }
  for (const url of [
    "http://youtu.be/dQw4w9WgXcQ",
    "javascript:alert(1)",
    "https://evil.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=corto",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ%22%20onload%3Dx",
    "https://vimeo.com/abc",
    "no es un enlace",
    "",
  ]) {
    test(`se rechaza: «${url}»`, () => {
      expect(aIncrustable(url)).toBeNull();
    });
  }
});
