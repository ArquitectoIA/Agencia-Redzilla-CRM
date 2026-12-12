/**
 * [Visual 10] Cambia el tema con un desvanecimiento suave: pone una clase unos instantes en <html> (ver `.tema-cambiando`
 * en globals.css) para que los colores pasen de uno al otro en vez de saltar. Para quitarlo, basta llamar a `setTheme` directo.
 */
export function cambiarTema(setTheme: (tema: string) => void, tema: "light" | "dark") {
  const html = document.documentElement;
  html.classList.add("tema-cambiando");
  setTheme(tema);
  window.setTimeout(() => html.classList.remove("tema-cambiando"), 450);
}
