import type { Page } from "@playwright/test";

/**
 * F1 · Revisión de una pantalla en celular. Mide lo que el estándar de celular exige y devuelve la lista de hallazgos
 * (vacía si todo está bien). Mide el documento y también `main`, porque la app recorta ahí y el documento no lo delata.
 */
export interface Hallazgo {
  tipo: "desborde-documento" | "desborde-main" | "fuera-de-pantalla" | "toque-pequeno" | "tapado" | "texto-cortado";
  detalle: string;
}

export async function auditar(page: Page, opciones: { ignorar?: string[]; fase?: "reposo" | "final" } = {}): Promise<Hallazgo[]> {
  return page.evaluate(({ ignorar, fase }) => {
    const final = fase === "final";
    if (final) {
      // Lo último de cada lista que se desliza queda al fondo: ahí es donde una barra fija lo taparía.
      window.scrollTo(0, document.documentElement.scrollHeight);
      for (const e of document.querySelectorAll<HTMLElement>("main, main *")) if (e.scrollHeight > e.clientHeight + 1 && ["auto", "scroll"].includes(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight;
    }
    const hallazgos: { tipo: Hallazgo["tipo"]; detalle: string }[] = [];
    const ancho = window.innerWidth;
    const raiz = document.documentElement;
    const gutter = raiz.style.scrollbarGutter;
    raiz.style.scrollbarGutter = "auto";
    if (raiz.scrollWidth - raiz.clientWidth > 0) hallazgos.push({ tipo: "desborde-documento", detalle: `${raiz.scrollWidth - raiz.clientWidth} px` });
    raiz.style.scrollbarGutter = gutter;

    const nombre = (e: Element) => {
      const h = e as HTMLElement;
      const texto = (h.getAttribute("aria-label") || h.innerText || h.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `${e.tagName.toLowerCase()}${e instanceof HTMLInputElement ? `(${e.type}${e.id ? "#" + e.id : ""} ${e.className.slice(0, 40)})` : ""}${h.getAttribute("data-testid") ? `[${h.getAttribute("data-testid")}]` : ""} «${texto}»`;
    };
    const visible = (e: Element) => {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const s = getComputedStyle(e);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
      if (s.position === "absolute" && (s.clip === "rect(0px, 0px, 0px, 0px)" || (r.width <= 1 && r.height <= 1))) return false;
      return true;
    };
    // Con una ventana abierta solo se mide la ventana: lo de atrás queda tapado a propósito.
    const ventanas = [...document.querySelectorAll('[role=dialog], dialog[open]')].filter((d) => visible(d) && !d.closest('[aria-hidden=true]'));
    const ventana = ventanas.at(-1) ?? null;
    const ignorado = (e: Element) =>
      ignorar.some((s) => e.closest(s)) || !!e.closest('[aria-hidden=true]') || getComputedStyle(e).pointerEvents === 'none' || (!!ventana && !ventana.contains(e));
    // Dentro de una tira que se desliza a propósito (`overflow-x: auto`), salirse por la derecha no es un fallo.
    const enTira = (e: Element) => {
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth) return true;
      }
      return false;
    };

    const main = document.querySelector("main");
    if (main && main.scrollWidth - main.clientWidth > 1) hallazgos.push({ tipo: "desborde-main", detalle: `${main.scrollWidth - main.clientWidth} px` });

    const todos = [...document.querySelectorAll("body *")].filter((e) => visible(e) && !ignorado(e));
    for (const e of todos) {
      const r = e.getBoundingClientRect();
      if ((r.right > ancho + 1 || r.left < -1) && !enTira(e) && getComputedStyle(e).position !== "fixed" && e.children.length === 0) {
        hallazgos.push({ tipo: "fuera-de-pantalla", detalle: `${nombre(e)} x ${Math.round(r.left)}–${Math.round(r.right)}` });
      }
    }

    const tactiles = todos.filter((e) => e.matches("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=menuitem], [role=tab], [role=link], [role=checkbox], [role=switch]"));
    for (const e of tactiles) {
      const h = e as HTMLElement;
      // Un campo de un grupo (casilla, interruptor) cuenta con su etiqueta; el alto real incluye la ampliación invisible.
      const extra = Math.max(...(["::before", "::after"] as const).map((p) => {
        const c = getComputedStyle(e, p);
        return c.position === "absolute" ? Math.max(parseFloat(c.minHeight) || 0, parseFloat(c.height) || 0) : 0;
      }));
      const alto = Math.max(h.offsetHeight, extra, e.closest("label")?.getBoundingClientRect().height ?? 0);
      // Un enlace dentro de una frase (WCAG 2.5.8) no necesita medir 44 px: el texto que lo rodea no se parte.
      const enFrase = e.tagName === "A" && !!e.closest("p, li") && (e.parentElement?.innerText ?? "").trim().length > (h.innerText ?? "").trim().length + 3;
      if (alto < 43.5 && !enFrase) hallazgos.push({ tipo: "toque-pequeno", detalle: `${nombre(e)} ${Math.round(alto)} px` });
    }

    // Tapado: el elemento está en pantalla y lo que se toca en su centro no es él.
    for (const e of tactiles) {
      const r = e.getBoundingClientRect();
      // Solo si el centro está a la vista: una mitad asomada por el borde de un panel que se desliza no cuenta.
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cy < 1 || cy > window.innerHeight - 1 || cx < 1 || cx > ancho - 1) continue;
      const x = Math.min(Math.max(r.left + r.width / 2, 1), ancho - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 1), window.innerHeight - 1);
      const arriba = document.elementFromPoint(x, y);
      if (arriba && !e.contains(arriba) && !arriba.contains(e) && !(arriba.closest("label") && arriba.closest("label") === e.closest("label"))) {
        hallazgos.push({ tipo: "tapado", detalle: `${nombre(e)} [${`${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} ${e.className.toString().slice(-40)}`}] por ${nombre(arriba)}` });
      }
    }

    // Texto cortado sin puntos suspensivos y sin salto de línea.
    for (const e of todos) {
      const h = e as HTMLElement;
      const s = getComputedStyle(h);
      if (e.children.length === 0 && h.innerText?.trim() && h.scrollWidth > h.clientWidth + 1 && s.overflowX === "hidden" && s.textOverflow !== "ellipsis") {
        hallazgos.push({ tipo: "texto-cortado", detalle: `${nombre(e)} ${h.scrollWidth}>${h.clientWidth}` });
      }
    }
    // «Tapado» solo cuenta al final de la página, donde la barra fija ya no deja pasar nada por debajo.
    return hallazgos.filter((h) => (h.tipo === "tapado") === final);
  }, { ignorar: opciones.ignorar ?? [], fase: opciones.fase ?? "reposo" });
}
