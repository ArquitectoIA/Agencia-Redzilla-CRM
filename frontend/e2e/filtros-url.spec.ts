import { expect, test } from "@playwright/test";
import { alternarEtiqueta, escribirFiltros, etiquetasDelFiltro, leerFiltros, SLUG_DE_VISTA } from "../src/features/inbox/lib/filters";
import type { InboxView } from "../src/features/inbox/types";

/**
 * La dirección (URL) es la fuente de verdad de la lista de la Bandeja: vista, filtros, búsqueda y orden.
 * Estas pruebas no abren el navegador: comprueban solo cómo se lee y se escribe esa dirección.
 */
const EQUIPO: InboxView[] = ["all", "unread", "unanswered", "mine", "unassigned", "handoff", "overdue", "bot"];
const ASESOR: InboxView[] = ["unread", "unanswered", "mine", "handoff", "overdue"];
const leer = (consulta: string, porDefecto: InboxView = "unanswered", permitidas = EQUIPO) =>
  leerFiltros(new URLSearchParams(consulta), porDefecto, permitidas);

test.describe("Filtros en la dirección: lectura", () => {
  test("sin parámetros usa la vista por defecto y ningún filtro", () => {
    expect(leer("")).toEqual({ view: "unanswered", sort: "recent" });
  });

  test("cada vista tiene un nombre en español en la dirección, y se lee de vuelta", () => {
    expect(SLUG_DE_VISTA).toEqual({
      all: "todas",
      unread: "no-leidas",
      unanswered: "sin-responder",
      mine: "mias",
      unassigned: "sin-asignar",
      overdue: "vencidas",
      bot: "con-ia",
      handoff: "requiere-asesor",
    });
    for (const [vista, slug] of Object.entries(SLUG_DE_VISTA)) expect(leer(`vista=${slug}`).view).toBe(vista);
  });

  test("una vista desconocida, o que el rol no tiene, cae en la vista por defecto", () => {
    expect(leer("vista=inventada").view).toBe("unanswered");
    expect(leer("vista=todas", "mine", ASESOR).view).toBe("mine"); // el asesor no tiene «Todas»
    expect(leer("vista=sin-asignar", "mine", ASESOR).view).toBe("mine");
    expect(leer("vista=vencidas", "mine", ASESOR).view).toBe("overdue");
  });

  test("lee canal, responsable, etiqueta, búsqueda y orden", () => {
    expect(leer("vista=todas&canal=c1&responsable=u1&etiqueta=t1&q=precio&orden=sla")).toEqual({
      view: "all",
      channelId: "c1",
      assigneeId: "u1",
      tagId: "t1",
      search: "precio",
      sort: "sla",
    });
  });

  test("la búsqueda se recorta, una vacía se ignora y un orden desconocido es «recientes»", () => {
    expect(leer("q=%20%20hola%20%20").search).toBe("hola");
    expect(leer("q=%20%20").search).toBeUndefined();
    expect(leer("orden=raro").sort).toBe("recent");
  });

  test("ignora parámetros vacíos", () => {
    expect(leer("canal=&responsable=&etiqueta=")).toEqual({ view: "unanswered", sort: "recent" });
  });
});

test.describe("Filtros en la dirección: escritura", () => {
  test("la vista por defecto y el orden por defecto no ensucian la dirección", () => {
    expect(escribirFiltros({ view: "unanswered", sort: "recent" }, "unanswered")).toBe("");
    expect(escribirFiltros({ view: "mine", sort: "recent" }, "mine")).toBe("");
  });

  test("escribe la vista elegida con su nombre en español", () => {
    expect(escribirFiltros({ view: "all", sort: "recent" }, "unanswered")).toBe("vista=todas");
    expect(escribirFiltros({ view: "unanswered", sort: "recent" }, "mine")).toBe("vista=sin-responder");
  });

  test("escribe los filtros en un orden estable", () => {
    const consulta = escribirFiltros(
      { view: "all", channelId: "c1", assigneeId: "u1", tagId: "t1", search: "precio", sort: "sla" },
      "unanswered",
    );
    expect(consulta).toBe("vista=todas&canal=c1&responsable=u1&etiqueta=t1&q=precio&orden=sla");
  });

  test("codifica los caracteres especiales de la búsqueda", () => {
    expect(escribirFiltros({ view: "all", search: "¿qué precio? & más", sort: "recent" }, "unanswered")).toBe(
      "vista=todas&q=%C2%BFqu%C3%A9+precio%3F+%26+m%C3%A1s",
    );
  });

  test("leer lo escrito devuelve los mismos filtros (ida y vuelta)", () => {
    const filtros = { view: "bot" as const, channelId: "c9", search: "hola mundo", sort: "sla" as const };
    expect(leer(escribirFiltros(filtros, "unanswered"))).toEqual(filtros);
  });
});

test.describe("Varias etiquetas en el filtro", () => {
  test("una o varias ids separadas por coma se leen como lista, sin vacíos ni espacios", () => {
    expect(etiquetasDelFiltro(undefined)).toEqual([]);
    expect(etiquetasDelFiltro("")).toEqual([]);
    expect(etiquetasDelFiltro("a")).toEqual(["a"]);
    expect(etiquetasDelFiltro(" a ,, b,")).toEqual(["a", "b"]);
  });

  test("marcar agrega, desmarcar quita, y sin ninguna no queda filtro", () => {
    expect(alternarEtiqueta(undefined, "a")).toBe("a");
    expect(alternarEtiqueta("a", "b")).toBe("a,b");
    expect(alternarEtiqueta("a,b", "a")).toBe("b");
    expect(alternarEtiqueta("b", "b")).toBeUndefined();
  });

  test("varias etiquetas hacen el viaje de ida y vuelta por la dirección", () => {
    const filtros = { view: "all" as const, tagId: "a,b", sort: "recent" as const };
    expect(leer(escribirFiltros(filtros, "unanswered"))).toEqual(filtros);
  });
});
