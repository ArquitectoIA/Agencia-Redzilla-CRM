import type { Page, Request } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test, USUARIOS } from "./fixtures";

/**
 * Plantillas, parte 2 (spec plantillas-gestion): crear, editar, borrar, subir el archivo y dar el permiso.
 * En local no hay Meta: las rutas de plantillas se contestan en el navegador con una lista en memoria, y se
 * comprueba lo que la pantalla manda. El servidor de verdad (permiso, Meta, archivo, empresa) está en
 * backend/test/templates-management.e2e-spec.ts.
 */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

type Plantilla = Record<string, unknown> & { id: string; name: string; status: string };

const deMeta = (over: Record<string, unknown> = {}): Plantilla => {
  const body = (over.body as string) ?? "Hola {{1}}, tu pedido va en camino.";
  return {
    id: "t_pedido",
    name: "pedido_enviado",
    language: "es",
    category: "UTILITY",
    status: "APPROVED",
    wabaId: "waba1",
    metaId: "111",
    parameterFormat: "POSITIONAL",
    channels: ["WhatsApp Meta Pruebas"],
    media: null,
    components: [{ type: "BODY", text: body, example: { body_text: [["Ana"]] } }],
    structure: { body, buttons: [], slots: [{ key: "body.1", component: "body", name: "1" }] },
    ...over,
    body,
  };
};

interface Enviado {
  metodo: string;
  ruta: string;
  datos: Record<string, unknown> | null;
  archivo: string | null;
}

/** Lo que viaja en un formulario con archivo: el texto «data» y el nombre del archivo. */
function leerFormulario(peticion: Request): Pick<Enviado, "datos" | "archivo"> {
  const crudo = peticion.postDataBuffer()?.toString("utf8") ?? "";
  const datos = /name="data"\r\n\r\n([\s\S]*?)\r\n--/.exec(crudo)?.[1];
  return { datos: datos ? JSON.parse(datos) : null, archivo: /name="file"; filename="([^"]*)"/.exec(crudo)?.[1] ?? null };
}

/** Contesta las rutas de plantillas con una lista en memoria. Devuelve lo que la pantalla mandó. */
async function metaFalsa(page: Page, iniciales: Plantilla[], opciones: { uso?: { automations: number; reminders: number }; fallaAlCrear?: string; sinCuentas?: boolean } = {}) {
  let lista = [...iniciales];
  const enviados: Enviado[] = [];
  const estructura = (d: Record<string, unknown>, conArchivo: boolean) => {
    const header = d.header as { type: string; text?: string } | undefined;
    const media = header && header.type !== "TEXT" ? header.type : undefined;
    return {
      body: d.body,
      ...(header?.type === "TEXT" ? { header: header.text } : {}),
      ...(media ? { headerMedia: media, ...(conArchivo ? {} : { needsMedia: true }) } : {}),
      ...(d.footer ? { footer: d.footer } : {}),
      buttons: ((d.buttons as { text: string }[]) ?? []).map((b) => b.text),
      slots: [],
    };
  };
  const ficha = (nombre: string | null) => (nombre ? { kind: "IMAGE", mimeType: "image/png", fileName: nombre, sizeBytes: PNG.length } : null);

  await page.route(/\/api\/templates(\/[^?]*)?(\?.*)?$/, async (route) => {
    const peticion = route.request();
    const metodo = peticion.method();
    const ruta = new URL(peticion.url()).pathname.replace(/^.*\/api\/templates/, "");
    const id = ruta.split("/")[1];
    const registrar = () => {
      const enviado = { metodo, ruta, ...leerFormulario(peticion) };
      enviados.push(enviado);
      return enviado;
    };
    if (ruta === "/management") return route.fulfill({ json: { canManage: true, accounts: opciones.sinCuentas ? [] : [{ wabaId: "waba1", channels: ["WhatsApp Meta Pruebas"] }] } });
    if (ruta === "" && metodo === "GET") return route.fulfill({ json: lista });
    if (ruta === "" && metodo === "POST") {
      const { datos, archivo } = registrar();
      if (opciones.fallaAlCrear) return route.fulfill({ status: 422, json: { message: opciones.fallaAlCrear } });
      const nueva = deMeta({ id: `t_${lista.length + 1}`, metaId: "999", name: datos!.name, language: datos!.language, category: datos!.category, status: "PENDING", body: datos!.body, components: [], structure: estructura(datos!, Boolean(archivo && datos!.keepFile)), media: ficha(archivo && datos!.keepFile ? archivo : null) });
      lista = [...lista, nueva];
      return route.fulfill({ status: 201, json: nueva });
    }
    if (ruta.endsWith("/usage")) return route.fulfill({ json: opciones.uso ?? { automations: 0, reminders: 0 } });
    if (ruta.endsWith("/media") && metodo === "GET") return route.fulfill({ contentType: "image/png", body: PNG });
    if (ruta.endsWith("/media") && metodo === "DELETE") {
      registrar();
      lista = lista.map((t) => (t.id === id ? { ...t, media: null, structure: { ...(t.structure as object), needsMedia: true } } : t));
      return route.fulfill({ json: lista.find((t) => t.id === id) });
    }
    if (ruta.endsWith("/media") && metodo === "PUT") {
      const { archivo } = registrar();
      lista = lista.map((t) => (t.id === id ? { ...t, media: ficha(archivo), structure: { ...(t.structure as object), needsMedia: undefined } } : t));
      return route.fulfill({ json: lista.find((t) => t.id === id) });
    }
    if (metodo === "PATCH") {
      const { datos } = registrar();
      lista = lista.map((t) => (t.id === id ? { ...t, status: "PENDING", body: datos!.body, structure: estructura(datos!, true) } : t));
      return route.fulfill({ json: lista.find((t) => t.id === id) });
    }
    if (metodo === "DELETE") {
      registrar();
      lista = lista.filter((t) => t.id !== id);
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fallback();
  });
  return enviados;
}

async function abrirPlantillas(page: Page) {
  await abrir(page, "/ajustes");
  await page.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Plantillas de WhatsApp" })).toBeVisible();
}

const formulario = (page: Page, titulo = "Nueva plantilla") => page.getByRole("dialog", { name: titulo });
const fila = (page: Page, nombre: string) => page.getByRole("listitem", { name: `Plantilla ${nombre}`, exact: true });
/** Píxeles que sobran a lo ancho dentro de la ventana emergente. */
const sobra = (page: Page, titulo?: string) => formulario(page, titulo).evaluate((el) => el.scrollWidth - el.clientWidth);

test.describe("Gestión de plantillas (con permiso)", () => {
  test("B5 a B7 y B24: se crea con un dato y botones; la vista previa lo muestra y queda en revisión", async ({ app }) => {
    const enviados = await metaFalsa(app, []);
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    const f = formulario(app);
    await f.getByRole("textbox", { name: "Nombre" }).fill("Promoción de Navidad!");
    await expect(f.getByRole("textbox", { name: "Nombre" })).toHaveValue("promocion_de_navidad_");
    await f.getByRole("combobox", { name: "Categoría" }).selectOption("MARKETING");

    // Sin mensaje no se envía: dice qué falta.
    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(f.getByRole("alert", { name: "Qué falta" })).toContainText("Escribe el texto del mensaje");
    expect(enviados).toEqual([]);

    await f.getByRole("textbox", { name: "Mensaje" }).fill("Hola ");
    await f.getByRole("button", { name: "Agregar dato {{1}}" }).click();
    await f.getByRole("textbox", { name: "Mensaje" }).pressSequentially(", llegó la promoción.");
    await expect(f.getByRole("textbox", { name: "Mensaje" })).toHaveValue("Hola {{1}}, llegó la promoción.");
    await expect(f.getByRole("alert", { name: "Qué falta" })).toContainText("Falta el ejemplo del dato {{1}}");
    await f.getByRole("textbox", { name: "Ejemplo de {{1}}" }).fill("Ana");
    await f.getByRole("textbox", { name: "Pie" }).fill("Redzilla");
    await f.getByRole("button", { name: "Respuesta rápida" }).click();
    await f.getByRole("textbox", { name: "Texto del botón 1" }).fill("Me interesa");
    await f.getByRole("button", { name: "Enlace" }).click();
    await f.getByRole("textbox", { name: "Texto del botón 2" }).fill("Ver tienda");
    await f.getByRole("textbox", { name: "Enlace del botón 2" }).fill("https://redzilla.co/tienda");

    const vista = f.getByRole("group", { name: "Vista previa" });
    for (const texto of ["Hola Ana, llegó la promoción.", "Redzilla", "Me interesa", "Ver tienda"]) await expect(vista).toContainText(texto);
    await expect(f.getByRole("alert", { name: "Qué falta" })).toHaveCount(0);
    expect(await sobra(app)).toBeLessThanOrEqual(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);

    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(f).toBeHidden();
    expect(enviados).toEqual([
      {
        metodo: "POST",
        ruta: "",
        archivo: null,
        datos: {
          wabaId: "waba1",
          name: "promocion_de_navidad",
          language: "es",
          category: "MARKETING",
          body: "Hola {{1}}, llegó la promoción.",
          examples: ["Ana"],
          footer: "Redzilla",
          buttons: [
            { type: "QUICK_REPLY", text: "Me interesa" },
            { type: "URL", text: "Ver tienda", url: "https://redzilla.co/tienda" },
          ],
        },
      },
    ]);
    await expect(fila(app, "promocion_de_navidad")).toContainText("En revisión");
    await expect(fila(app, "promocion_de_navidad").getByRole("button", { name: /^Editar/ })).toHaveCount(0);
  });

  test("B8, B9 y B31: con imagen exige la muestra, la enseña en la vista previa y deja elegir si queda fija", async ({ app }) => {
    const enviados = await metaFalsa(app, []);
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    const f = formulario(app);
    await f.getByRole("textbox", { name: "Nombre" }).fill("catalogo");
    await f.getByRole("combobox", { name: "Encabezado" }).selectOption("IMAGE");
    await f.getByRole("textbox", { name: "Mensaje" }).fill("Mira nuestro catálogo.");
    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(f.getByRole("alert", { name: "Qué falta" })).toContainText("Sube la imagen del encabezado");

    // Un archivo que no es imagen se rechaza antes de salir del navegador.
    await f.getByLabel("Archivo del encabezado").setInputFiles({ name: "catalogo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
    await expect(f.getByRole("alert").filter({ hasText: /JPG o PNG/ }).first()).toBeVisible();
    expect(enviados).toEqual([]);

    await f.getByLabel("Archivo del encabezado").setInputFiles({ name: "catalogo.png", mimeType: "image/png", buffer: PNG });
    await expect(f.getByRole("img", { name: "Imagen del encabezado" })).toBeVisible();
    await expect(f.getByRole("alert", { name: "Qué falta" })).toHaveCount(0);
    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(f).toBeHidden();
    expect(enviados).toHaveLength(1);
    // Por defecto el archivo se elige en cada envío: la muestra va a Meta y no queda fija.
    expect(enviados[0]).toMatchObject({ metodo: "POST", archivo: "catalogo.png", datos: { name: "catalogo", header: { type: "IMAGE" }, body: "Mira nuestro catálogo.", examples: [], buttons: [], keepFile: false } });
    await expect(fila(app, "catalogo")).toContainText("Con imagen");
    await expect(fila(app, "catalogo")).toContainText("Archivo al enviar");
    // El detalle se lee al abrir la fila.
    await fila(app, "catalogo").getByRole("button", { name: "Ver catalogo" }).click();
    await expect(fila(app, "catalogo")).toContainText("elige la imagen en cada envío");
    await fila(app, "catalogo").getByRole("button", { name: "Ver catalogo" }).click();

    // Otra, con «Enviar siempre este archivo»: queda fija.
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    await f.getByRole("textbox", { name: "Nombre" }).fill("catalogo_fijo");
    await f.getByRole("combobox", { name: "Encabezado" }).selectOption("IMAGE");
    await f.getByRole("textbox", { name: "Mensaje" }).fill("Mira nuestro catálogo.");
    await f.getByLabel("Archivo del encabezado").setInputFiles({ name: "siempre.png", mimeType: "image/png", buffer: PNG });
    await f.getByRole("radio", { name: /Enviar siempre este archivo/ }).check();
    expect(await sobra(app)).toBeLessThanOrEqual(0);
    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(f).toBeHidden();
    expect(enviados[1]).toMatchObject({ metodo: "POST", archivo: "siempre.png", datos: { name: "catalogo_fijo", keepFile: true } });
    await expect(fila(app, "catalogo_fijo")).toContainText("Archivo fijo: siempre.png");
  });

  test("B10: si Meta la rechaza, el motivo se ve y el formulario conserva lo escrito", async ({ app }) => {
    await metaFalsa(app, [], { fallaAlCrear: "Meta no aceptó la plantilla: ya existe una con ese nombre." });
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    const f = formulario(app);
    await f.getByRole("textbox", { name: "Nombre" }).fill("aviso");
    await f.getByRole("textbox", { name: "Mensaje" }).fill("Hoy cerramos temprano.");
    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(f.getByRole("alert").filter({ hasText: "ya existe una con ese nombre" })).toBeVisible();
    await expect(f.getByRole("textbox", { name: "Mensaje" })).toHaveValue("Hoy cerramos temprano.");
  });

  test("B14 y B15: editar conserva nombre, idioma y categoría de una aprobada, y la deja en revisión", async ({ app }) => {
    const enviados = await metaFalsa(app, [deMeta()]);
    await abrirPlantillas(app);
    await fila(app, "pedido_enviado").getByRole("button", { name: "Editar pedido_enviado" }).click();
    const f = formulario(app, "Editar plantilla");
    await expect(f.getByRole("textbox", { name: "Nombre" })).toBeDisabled();
    await expect(f.getByRole("combobox", { name: "Idioma" })).toBeDisabled();
    await expect(f.getByRole("combobox", { name: "Categoría" })).toBeDisabled();
    await expect(f.getByRole("textbox", { name: "Ejemplo de {{1}}" })).toHaveValue("Ana");
    await f.getByRole("textbox", { name: "Mensaje" }).fill("Hola {{1}}, tu pedido ya salió.");
    expect(await sobra(app, "Editar plantilla")).toBeLessThanOrEqual(0);
    await f.getByRole("button", { name: "Guardar y enviar a revisión" }).click();
    await expect(f).toBeHidden();
    expect(enviados).toEqual([{ metodo: "PATCH", ruta: "/t_pedido", archivo: null, datos: { category: "UTILITY", body: "Hola {{1}}, tu pedido ya salió.", examples: ["Ana"], buttons: [] } }]);
    const pedido = fila(app, "pedido_enviado");
    await expect(pedido).toContainText("En revisión");
    await expect(pedido).toContainText("Meta la está revisando");
    await expect(pedido.getByRole("button", { name: /^Editar/ })).toHaveCount(0);
  });

  test("B17, B18 y B24: borrar pide confirmación, avisa de los envíos que la usan y la quita de la lista", async ({ app }) => {
    const enviados = await metaFalsa(app, [deMeta()], { uso: { automations: 2, reminders: 1 } });
    await abrirPlantillas(app);
    await fila(app, "pedido_enviado").getByRole("button", { name: "Borrar pedido_enviado" }).click();
    const aviso = app.getByRole("dialog", { name: "Borrar plantilla" });
    await expect(aviso).toContainText("No se puede deshacer");
    await expect(aviso).toContainText("30 días");
    await expect(aviso.getByRole("alert")).toContainText("2 automatizaciones y 1 recordatorio pendiente");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    // Cancelar no borra nada.
    await aviso.getByRole("button", { name: "Cancelar" }).click();
    await expect(aviso).toBeHidden();
    expect(enviados).toEqual([]);
    await fila(app, "pedido_enviado").getByRole("button", { name: "Borrar pedido_enviado" }).click();
    await app.getByRole("dialog", { name: "Borrar plantilla" }).getByRole("button", { name: "Borrar en Meta" }).click();
    await expect(fila(app, "pedido_enviado")).toHaveCount(0);
    expect(enviados).toEqual([{ metodo: "DELETE", ruta: "/t_pedido", archivo: null, datos: null }]);
  });

  test("B29 y B30: a una plantilla con imagen se le pone un archivo fijo, y quitarlo pide confirmar y avisa de los envíos que la usan", async ({ app }) => {
    const sinArchivo = deMeta({ id: "t_img", name: "oferta_con_imagen", body: "Mira", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Mira" }], structure: { body: "Mira", buttons: [], slots: [], headerMedia: "IMAGE", needsMedia: true } });
    const enviados = await metaFalsa(app, [sinArchivo], { uso: { automations: 1, reminders: 2 } });
    await abrirPlantillas(app);
    const oferta = fila(app, "oferta_con_imagen");
    await expect(oferta).toContainText("Archivo al enviar");
    await expect(oferta.getByRole("button", { name: /Quitar archivo fijo/ })).toHaveCount(0);
    await oferta.getByLabel("Archivo fijo de oferta_con_imagen").setInputFiles({ name: "oferta.png", mimeType: "image/png", buffer: PNG });
    await expect(oferta).toContainText("Archivo fijo: oferta.png");
    await expect(oferta).not.toContainText("Archivo al enviar");
    await oferta.getByRole("button", { name: "Quitar archivo fijo de oferta_con_imagen" }).click();
    const aviso = app.getByRole("dialog", { name: "Quitar archivo fijo" });
    await expect(aviso.getByRole("alert")).toContainText("1 automatización y 2 recordatorios pendientes: sin archivo fijo, esos envíos dejarán de salir");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    // Cancelar lo deja como estaba.
    await aviso.getByRole("button", { name: "Cancelar" }).click();
    await expect(aviso).toBeHidden();
    await expect(oferta).toContainText("Archivo fijo: oferta.png");
    expect(enviados).toHaveLength(1);
    await oferta.getByRole("button", { name: "Quitar archivo fijo de oferta_con_imagen" }).click();
    await app.getByRole("dialog", { name: "Quitar archivo fijo" }).getByRole("button", { name: "Quitar archivo", exact: true }).click();
    await expect(oferta).toContainText("Archivo al enviar");
    await expect(oferta).not.toContainText("Archivo fijo: oferta.png");
    expect(enviados).toEqual([
      { metodo: "PUT", ruta: "/t_img/media", archivo: "oferta.png", datos: null },
      { metodo: "DELETE", ruta: "/t_img/media", archivo: null, datos: null },
    ]);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("B30: quitar el archivo fijo de una plantilla que nadie usa no avisa de envíos y deja confirmar", async ({ app }) => {
    const conFijo = deMeta({ id: "t_img", name: "oferta_con_imagen", body: "Mira", media: { kind: "IMAGE", mimeType: "image/png", fileName: "oferta.png", sizeBytes: PNG.length }, structure: { body: "Mira", buttons: [], slots: [], headerMedia: "IMAGE" } });
    const enviados = await metaFalsa(app, [conFijo]);
    await abrirPlantillas(app);
    await fila(app, "oferta_con_imagen").getByRole("button", { name: "Quitar archivo fijo de oferta_con_imagen" }).click();
    const aviso = app.getByRole("dialog", { name: "Quitar archivo fijo" });
    await expect(aviso.getByRole("button", { name: "Quitar archivo", exact: true })).toBeEnabled();
    await expect(aviso.getByRole("alert")).toHaveCount(0);
    await aviso.getByRole("button", { name: "Quitar archivo", exact: true }).click();
    await expect(fila(app, "oferta_con_imagen")).toContainText("Archivo al enviar");
    expect(enviados).toEqual([{ metodo: "DELETE", ruta: "/t_img/media", archivo: null, datos: null }]);
  });

  test("B32: al tocar una plantilla se abre su vista previa, con encabezado, pie, botones y archivo", async ({ app }) => {
    const completa = deMeta({ id: "t_c", name: "completa", media: { kind: "IMAGE", mimeType: "image/png", fileName: "fija.png", sizeBytes: PNG.length }, structure: { header: undefined, body: "Hola {{1}}, mira la oferta.", footer: "Redzilla", buttons: ["Me interesa", "Ver tienda"], slots: [], headerMedia: "IMAGE" } });
    const libre = deMeta({ id: "t_l", name: "libre", structure: { body: "Tu documento.", buttons: [], slots: [], headerMedia: "DOCUMENT", needsMedia: true } });
    await metaFalsa(app, [completa, libre]);
    await abrirPlantillas(app);
    await expect(app.getByRole("group", { name: "Vista previa" })).toHaveCount(0);
    await fila(app, "completa").getByRole("button", { name: "Ver completa" }).click();
    const vista = fila(app, "completa").getByRole("group", { name: "Vista previa" });
    for (const texto of ["Hola {{1}}, mira la oferta.", "Redzilla", "Me interesa", "Ver tienda"]) await expect(vista).toContainText(texto);
    await expect(vista.getByRole("img", { name: "Imagen de la plantilla" })).toBeVisible();
    // Abrir otra cierra la anterior; sin archivo fijo dice que se elige al enviar.
    await fila(app, "libre").getByRole("button", { name: "Ver libre" }).click();
    await expect(fila(app, "completa").getByRole("group", { name: "Vista previa" })).toHaveCount(0);
    await expect(fila(app, "libre").getByRole("group", { name: "Vista previa" })).toContainText("se elige al enviar");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await fila(app, "libre").getByRole("button", { name: "Ver libre" }).click();
    await expect(app.getByRole("group", { name: "Vista previa" })).toHaveCount(0);
  });

  test("lo que Redzy no maneja no se edita aquí, y las de ejemplo no tienen acciones", async ({ app }) => {
    const carrusel = deMeta({ id: "t_car", name: "carrusel_ofertas", structure: { body: "Mira", buttons: [], slots: [], unsupported: "Tiene un formato especial (carrusel, oferta u otro)" } });
    const conNombres = deMeta({ id: "t_nom", name: "con_nombres", parameterFormat: "NAMED" });
    const ejemplo = deMeta({ id: "t_ej", name: "seguimiento_general", wabaId: "", metaId: null, channels: [] });
    await metaFalsa(app, [carrusel, conNombres, ejemplo]);
    await abrirPlantillas(app);
    for (const nombre of ["carrusel_ofertas", "con_nombres"]) {
      await expect(fila(app, nombre)).toContainText("se edita en Meta");
      await expect(fila(app, nombre).getByRole("button", { name: /^Editar/ })).toHaveCount(0);
      await expect(fila(app, nombre).getByRole("button", { name: /^Borrar/ })).toHaveCount(1);
    }
    // Las de ejemplo solo se pueden mirar.
    await expect(fila(app, "seguimiento_general").getByRole("button")).toHaveText(["Seguimiento general"]);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});

test.describe("Gestión de plantillas: avisos", () => {
  test("B20: una rechazada muestra el motivo en español", async ({ app }) => {
    await metaFalsa(app, [deMeta({ status: "REJECTED", rejectedReason: "INVALID_FORMAT" }), deMeta({ id: "t_otro", name: "otro_motivo", status: "REJECTED", rejectedReason: "ALGO_NUEVO" })]);
    await abrirPlantillas(app);
    await expect(fila(app, "pedido_enviado")).toContainText("Rechazada");
    await expect(fila(app, "pedido_enviado")).toContainText("Motivo: El formato no cumple las reglas de Meta");
    // Un motivo que Redzy no conoce se muestra tal cual, antes que callarlo.
    await expect(fila(app, "otro_motivo")).toContainText("Motivo: ALGO_NUEVO");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("B22: solo con números simulados, «Nueva plantilla» explica que hace falta uno real", async ({ app }) => {
    const enviados = await metaFalsa(app, [], { sinCuentas: true });
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    const f = formulario(app);
    await expect(f).toContainText("hace falta un número real de WhatsApp conectado");
    await expect(f.getByRole("button", { name: "Enviar a revisión" })).toHaveCount(0);
    expect(enviados).toEqual([]);
  });
});

test.describe("Permiso de plantillas en Equipo", () => {
  test.use({ rol: "propietario" });

  test("B2: el propietario lo da y lo quita persona por persona; queda guardado", async ({ app }) => {
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Equipo", exact: true }).click();
    const persona = (correo: string) => app.getByRole("listitem").filter({ hasText: correo });
    const permiso = persona(USUARIOS.asesor).getByRole("switch", { name: "Puede gestionar plantillas" });
    await expect(permiso).not.toBeChecked();
    // Propietario y observador no llevan el interruptor: uno siempre puede, el otro nunca.
    await expect(persona(USUARIOS.propietario).getByRole("switch", { name: "Puede gestionar plantillas" })).toHaveCount(0);
    await expect(persona(USUARIOS.observador).getByRole("switch", { name: "Puede gestionar plantillas" })).toHaveCount(0);

    await permiso.click();
    await expect(permiso).toBeChecked();
    await app.reload();
    await app.getByRole("main").getByRole("button", { name: "Equipo", exact: true }).click();
    await expect(permiso).toBeChecked();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    // Se deja como estaba para las demás pruebas.
    await permiso.click();
    await expect(permiso).not.toBeChecked();
  });
});

test.describe("Plantilla con archivo en la conversación", () => {
  const mensaje = (conversationId: string | undefined, archivo: string) => ({ id: "e2e_con_imagen", conversationId, direction: "OUTBOUND", senderType: "USER", senderUserId: null, type: "TEMPLATE", body: "Hola Carlos, mira la oferta.", mediaUrl: null, templateName: "oferta_con_imagen", status: "SENT", error: null, aiModel: null, createdAt: new Date().toISOString(), reactions: [], attachment: { id: "a1", kind: "IMAGE", mimeType: "image/png", fileName: archivo } });

  /** Contesta los dos caminos de envío y guarda lo que la pantalla mandó por cada uno. */
  async function preparar(app: Page, plantilla: Plantilla) {
    await metaFalsa(app, [plantilla]);
    await app.route("**/api/conversations/*/templates", (route) => route.fulfill({ json: [plantilla] }));
    await app.route(/\/api\/conversations\/[^/]+\/messages\/e2e_con_imagen\/media/, (route) => route.fulfill({ contentType: "image/png", body: PNG }));
    const sinArchivo: unknown[] = [];
    const conArchivo: Pick<Enviado, "datos" | "archivo">[] = [];
    await app.route("**/api/conversations/*/messages", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      sinArchivo.push(route.request().postDataJSON());
      await route.fulfill({ status: 201, json: mensaje(new URL(route.request().url()).pathname.split("/").at(-2), "oferta.png") });
    });
    await app.route("**/api/conversations/*/template-messages", async (route) => {
      const enviado = leerFormulario(route.request());
      conArchivo.push(enviado);
      await route.fulfill({ status: 201, json: mensaje(new URL(route.request().url()).pathname.split("/").at(-2), enviado.archivo ?? "") });
    });
    // Los datos de demostración envejecen y la ventana de 24 h se cierra: aquí se simula abierta.
    await app.route(/\/api\/conversations\/(?!counts)[^/?]+$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      try {
        const respuesta = await route.fetch();
        await route.fulfill({ response: respuesta, json: { ...(await respuesta.json()), send: { canSend: true, reason: null }, window: { applies: true, expiresAt: null, isOpen: true } } });
      } catch {
        // La página se cerró con una petición en vuelo (fin de la prueba).
      }
    });
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await app.getByRole("button", { name: "Plantillas" }).click();
    const selector = app.getByRole("dialog", { name: "Plantillas" });
    await selector.getByRole("button", { name: /oferta_con_imagen/ }).click();
    return { selector, sinArchivo, conArchivo };
  }
  const cuerpo = { body: "Hola {{1}}, mira la oferta.", buttons: [], slots: [{ key: "body.1", component: "body", name: "1" }], headerMedia: "IMAGE" };
  const fija = deMeta({ id: "t_img", name: "oferta_con_imagen", body: cuerpo.body, media: { kind: "IMAGE", mimeType: "image/png", fileName: "oferta.png", sizeBytes: PNG.length }, structure: cuerpo });
  const libre = deMeta({ id: "t_img", name: "oferta_con_imagen", body: cuerpo.body, structure: { ...cuerpo, needsMedia: true } });

  test("B11: con archivo fijo se ve la imagen antes de enviar y queda en el chat con su texto", async ({ app }) => {
    const { selector, sinArchivo, conArchivo } = await preparar(app, fija);
    await expect(selector.getByRole("img", { name: "Imagen de la plantilla" })).toBeVisible();
    await expect(selector).toContainText("Se envía el archivo fijo: oferta.png");
    expect(await selector.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await selector.getByRole("button", { name: "Enviar plantilla" }).click();
    await expect(selector).toBeHidden();
    expect(sinArchivo).toEqual([{ type: "TEMPLATE", templateId: "t_img", values: { "body.1": "Carlos" }, clientId: expect.any(String) }]);
    expect(conArchivo).toEqual([]);
    await expect(app.getByRole("main").getByRole("img", { name: "Hola Carlos, mira la oferta." })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("B33: programar una plantilla solo ofrece las plantillas que pueden salir solas (con archivo fijo), no las que piden elegirlo", async ({ app }) => {
    const sinFijo = deMeta({ id: "t_libre", name: "catalogo_del_dia", body: cuerpo.body, structure: { ...cuerpo, needsMedia: true } });
    await app.route("**/api/conversations/*/templates", (route) => route.fulfill({ json: [fija, sinFijo] }));
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await app.getByRole("button", { name: "Programar", exact: true }).first().click();
    await app.getByRole("dialog", { name: /Programar/ }).getByRole("radio", { name: /^Plantilla/ }).click();
    const opciones = app.getByRole("dialog", { name: /Programar/ }).getByRole("combobox", { name: "Plantilla" }).getByRole("option");
    await expect(opciones).toHaveText(["Elige una plantilla…", "oferta_con_imagen (es)"]);
  });

  test("B27: sin archivo fijo pide el archivo, no deja enviar sin él y lo manda con la plantilla", async ({ app }) => {
    const { selector, sinArchivo, conArchivo } = await preparar(app, libre);
    const enviar = selector.getByRole("button", { name: "Enviar plantilla" });
    await expect(selector.getByRole("group", { name: "Vista previa" })).toContainText("se elige al enviar");
    await expect(selector).toContainText("no tiene archivo fijo");
    await expect(enviar).toBeDisabled();
    // Un archivo que no es imagen no sirve.
    await selector.getByLabel("Archivo para este envío").setInputFiles({ name: "oferta.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
    await expect(selector.getByRole("alert")).toContainText("JPG o PNG");
    await expect(enviar).toBeDisabled();
    await selector.getByLabel("Archivo para este envío").setInputFiles({ name: "oferta de hoy.png", mimeType: "image/png", buffer: PNG });
    await expect(selector.getByRole("img", { name: "Imagen de la plantilla" })).toBeVisible();
    await expect(selector).toContainText("Elegido: oferta de hoy.png");
    expect(await selector.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await expect(enviar).toBeEnabled();
    await enviar.click();
    await expect(selector).toBeHidden();
    expect(conArchivo).toEqual([{ archivo: "oferta de hoy.png", datos: { templateId: "t_img", values: { "body.1": "Carlos" }, clientId: expect.any(String) } }]);
    expect(sinArchivo).toEqual([]);
    await expect(app.getByRole("main").getByRole("img", { name: "Hola Carlos, mira la oferta." })).toBeVisible();
  });

  test("B28: con archivo fijo se puede usar otro solo en este envío, y volver al fijo", async ({ app }) => {
    const { selector, sinArchivo, conArchivo } = await preparar(app, fija);
    await selector.getByLabel("Archivo para este envío").setInputFiles({ name: "solo-hoy.png", mimeType: "image/png", buffer: PNG });
    await expect(selector).toContainText("Elegido: solo-hoy.png");
    await selector.getByRole("button", { name: "Volver al archivo fijo" }).click();
    await expect(selector).toContainText("Se envía el archivo fijo: oferta.png");
    await selector.getByLabel("Archivo para este envío").setInputFiles({ name: "solo-hoy.png", mimeType: "image/png", buffer: PNG });
    await selector.getByRole("button", { name: "Enviar plantilla" }).click();
    await expect(selector).toBeHidden();
    expect(conArchivo).toEqual([{ archivo: "solo-hoy.png", datos: { templateId: "t_img", values: { "body.1": "Carlos" }, clientId: expect.any(String) } }]);
    expect(sinArchivo).toEqual([]);
  });
});

test("B12: una plantilla enviada con documento muestra en el chat el nombre del archivo y su texto una sola vez", async ({ app }) => {
  const enviado = { id: "e2e_con_pdf", conversationId: "x", direction: "OUTBOUND", senderType: "USER", senderUserId: null, type: "TEMPLATE", body: "Hola Ana, aquí va tu factura de diciembre.", mediaUrl: null, templateName: "factura", status: "DELIVERED", error: null, aiModel: null, createdAt: new Date(Date.UTC(2026, 11, 3, 15)).toISOString(), reactions: [], attachment: { id: "a2", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "factura-diciembre.pdf" } };
  await abrir(app, "/bandeja?vista=todas");
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: [enviado] });
  });
  await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  const chat = app.getByRole("main");
  await expect(chat.getByText("factura-diciembre.pdf")).toBeVisible();
  await expect(chat.getByText("Hola Ana, aquí va tu factura de diciembre.")).toHaveCount(1);
  expect(await desplazamientoHorizontal(app)).toBe(0);
});

/** Plantillas más fáciles de usar en Ajustes (spec plantillas-canales-ux, entrega 3: C30–C35). */
test.describe("Plantillas en Ajustes: lista y formulario más claros", () => {
  const varias = () => [
    deMeta(),
    deMeta({ id: "t_nav", name: "oferta_navidad", status: "PENDING", category: "MARKETING", body: "Llegó la promoción de diciembre." }),
    deMeta({ id: "t_rec", name: "cobro_vencido", status: "REJECTED", rejectedReason: "INVALID_FORMAT", body: "Tu factura venció." }),
    deMeta({ id: "t_cat", name: "catalogo", body: "Mira el catálogo.", structure: { body: "Mira el catálogo.", buttons: [], slots: [], headerMedia: "IMAGE", needsMedia: true } }),
  ];

  test("C30: se busca por nombre o texto y se filtra por estado, con contador", async ({ app }) => {
    await metaFalsa(app, varias());
    await abrirPlantillas(app);
    const buscador = app.getByRole("searchbox", { name: "Buscar plantilla" });
    const contador = app.getByRole("status").filter({ hasText: /plantillas?$/ });
    const filas = app.getByRole("listitem", { name: /^Plantilla / });
    const estado = (nombre: string) => app.getByRole("group", { name: "Estado de la plantilla" }).getByRole("button", { name: nombre, exact: true });
    await expect(contador).toHaveText("4 plantillas");
    await expect(app.getByRole("button", { name: "Quitar filtros" })).toHaveCount(0);
    await buscador.fill("PROMOCION");
    await expect(filas).toHaveCount(1);
    await expect(fila(app, "oferta_navidad")).toBeVisible();
    await expect(contador).toHaveText("1 de 4 plantillas");
    await buscador.fill("cobro vencido");
    await expect(fila(app, "cobro_vencido")).toBeVisible();
    await buscador.fill("");
    await estado("Rechazadas").click();
    await expect(filas).toHaveCount(1);
    await expect(fila(app, "cobro_vencido")).toBeVisible();
    await estado("Aprobadas").click();
    await expect(filas).toHaveCount(2);
    // Con un filtro puesto siempre hay cómo quitarlo, aunque queden resultados.
    await expect(app.getByRole("button", { name: "Quitar filtros" })).toBeVisible();
    await estado("En revisión").click();
    await expect(filas).toHaveCount(1);
    await expect(fila(app, "oferta_navidad")).toBeVisible();
    await estado("Aprobadas").click();
    await buscador.fill("navidad");
    await expect(filas).toHaveCount(0);
    await expect(app.getByText("Ninguna plantilla coincide")).toBeVisible();
    await app.getByRole("button", { name: "Quitar filtros" }).click();
    await expect(filas).toHaveCount(4);
    await expect(buscador).toHaveValue("");
    await expect(estado("Todas")).toHaveAttribute("aria-pressed", "true");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("C31: la fila muestra el nombre en palabras normales y deja el detalle para cuando se abre", async ({ app }) => {
    await metaFalsa(app, varias());
    await abrirPlantillas(app);
    const catalogo = fila(app, "catalogo");
    await expect(catalogo.getByRole("button", { name: "Ver catalogo" })).toHaveText("Catalogo");
    await expect(catalogo).toContainText("catalogo · Español");
    // Solo dos etiquetas, estado y categoría: lo demás es texto corrido.
    await expect(catalogo.getByText(/^(Aprobada|En revisión|Rechazada|Utilidad|Promoción|Con imagen|Archivo al enviar|Español)$/)).toHaveText(["Aprobada", "Utilidad"]);
    await expect(fila(app, "oferta_navidad").getByRole("button", { name: "Ver oferta_navidad" })).toHaveText("Oferta navidad");
    await expect(catalogo.getByText("quien la envía elige")).toHaveCount(0);
    await expect(catalogo.getByText("WhatsApp Meta Pruebas")).toHaveCount(0);
    await catalogo.getByRole("button", { name: "Ver catalogo" }).click();
    await expect(catalogo.getByText("quien la envía elige")).toBeVisible();
    await expect(catalogo.getByText("WhatsApp Meta Pruebas")).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("C32: mientras carga se avisa; si falla se puede reintentar", async ({ app }) => {
    await metaFalsa(app, varias());
    let soltar = () => {};
    const espera = new Promise<void>((listo) => (soltar = listo));
    let falla = true;
    await app.route(/\/api\/templates(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await espera;
      if (falla) return route.fulfill({ status: 500, json: { message: "No se pudo leer" } });
      return route.fallback();
    });
    await abrirPlantillas(app);
    await expect(app.getByRole("status", { name: "Cargando plantillas" })).toBeVisible();
    await expect(app.getByText("Todavía no hay plantillas")).toHaveCount(0);
    soltar();
    const reintentar = app.getByRole("button", { name: "Reintentar" });
    // La pantalla reintenta sola antes de mostrar el aviso.
    await expect(reintentar).toBeVisible({ timeout: 20_000 });
    await expect(app.getByRole("alert").filter({ hasText: "No se pudieron cargar las plantillas" })).toBeVisible();
    falla = false;
    await reintentar.click();
    await expect(fila(app, "catalogo")).toBeVisible();
  });

  test("C32: el resultado de «Actualizar plantillas» se puede cerrar", async ({ app }) => {
    await metaFalsa(app, varias());
    await app.route("**/api/templates/sync", (route) => route.fulfill({ json: { accounts: [] } }));
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Actualizar plantillas" }).click();
    const resultado = app.getByRole("status").filter({ hasText: "No hay números de WhatsApp reales" });
    await expect(resultado).toBeVisible();
    await app.getByRole("button", { name: "Cerrar aviso" }).click();
    await expect(resultado).toHaveCount(0);
  });

  test("C33: la vista previa va al lado en pantalla grande y a un toque en el celular", async ({ app }) => {
    await metaFalsa(app, []);
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    const f = formulario(app);
    const mensaje = f.getByRole("textbox", { name: "Mensaje" });
    const vista = f.getByRole("group", { name: "Vista previa" });
    await expect(vista).toContainText("Escribe el mensaje para verlo aquí.");
    await mensaje.fill("Hola, ya puedes pasar por tu pedido.");
    await expect(vista).toContainText("Hola, ya puedes pasar por tu pedido.");
    const irALaVista = f.getByRole("button", { name: "Ver vista previa" });
    if (app.viewportSize()!.width >= 1024) {
      const [campo, caja] = [await mensaje.boundingBox(), await vista.boundingBox()];
      expect(caja!.x).toBeGreaterThanOrEqual(campo!.x + campo!.width);
      await expect(vista).toBeInViewport();
      await expect(irALaVista).toBeHidden();
    } else {
      // Dos botones más alargan el formulario: en el celular la vista previa queda fuera de la pantalla.
      await f.getByRole("button", { name: "Respuesta rápida" }).click();
      await f.getByRole("button", { name: "Respuesta rápida" }).click();
      await mensaje.scrollIntoViewIfNeeded();
      await expect(vista).not.toBeInViewport();
      await irALaVista.click();
      await expect(vista).toBeInViewport();
    }
    expect(await sobra(app)).toBeLessThanOrEqual(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("C34: cada error sale junto a su campo y el foco va al primero", async ({ app }) => {
    const enviados = await metaFalsa(app, []);
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    const f = formulario(app);
    const nombre = f.getByRole("textbox", { name: "Nombre" });
    const mensaje = f.getByRole("textbox", { name: "Mensaje" });
    await expect(mensaje).not.toHaveAttribute("aria-invalid", "true");
    await f.getByRole("button", { name: "Respuesta rápida" }).click();
    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(nombre).toBeFocused();
    await expect(nombre).toHaveAttribute("aria-invalid", "true");
    await expect(nombre).toHaveAccessibleDescription(/Escribe un nombre para la plantilla/);
    await expect(mensaje).toHaveAccessibleDescription(/Escribe el texto del mensaje/);
    await expect(f.getByRole("textbox", { name: "Texto del botón 1" })).toHaveAccessibleDescription(/El botón 1 no tiene texto/);
    await expect(f.getByRole("alert", { name: "Qué falta" })).toContainText("Escribe el texto del mensaje");
    await nombre.fill("aviso");
    await expect(nombre).not.toHaveAttribute("aria-invalid", "true");
    await f.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(mensaje).toBeFocused();
    await mensaje.fill("Hola ");
    await f.getByRole("button", { name: "Agregar dato {{1}}" }).click();
    await mensaje.pressSequentially(" ya llegó.");
    await expect(mensaje).not.toHaveAttribute("aria-invalid", "true");
    await expect(f.getByRole("textbox", { name: "Ejemplo de {{1}}" })).toHaveAccessibleDescription(/Falta el ejemplo del dato \{\{1\}\}/);
    expect(enviados).toEqual([]);
    expect(await sobra(app)).toBeLessThanOrEqual(0);
  });

  test("C34: encabezado, archivo, pie y botones también avisan en su sitio", async ({ app }) => {
    await metaFalsa(app, []);
    await abrirPlantillas(app);
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    const f = formulario(app);
    const enviar = () => f.getByRole("button", { name: "Enviar a revisión" }).click();
    await f.getByRole("textbox", { name: "Nombre" }).fill("aviso");
    await f.getByRole("textbox", { name: "Mensaje" }).fill("Hola, ya llegó.");
    await f.getByRole("combobox", { name: "Encabezado" }).selectOption("TEXT");
    await f.getByRole("textbox", { name: "Pie" }).fill("Gracias {{1}}");
    await f.getByRole("button", { name: "Enlace" }).click();
    await f.getByRole("textbox", { name: "Texto del botón 1" }).fill("Ver");
    await f.getByRole("textbox", { name: "Enlace del botón 1" }).fill("tienda");
    await enviar();
    const encabezado = f.getByRole("textbox", { name: "Texto del encabezado" });
    await expect(encabezado).toBeFocused();
    await expect(encabezado).toHaveAccessibleDescription(/El encabezado está vacío/);
    await expect(f.getByRole("textbox", { name: "Pie" })).toHaveAccessibleDescription(/El pie no admite datos variables/);
    await expect(f.getByRole("textbox", { name: "Texto del botón 1" })).toHaveAccessibleDescription(/El enlace del botón 1 debe empezar por https/);
    await expect(f.getByRole("textbox", { name: "Mensaje" })).not.toHaveAttribute("aria-invalid", "true");
    await encabezado.fill("Pedido {{1}}");
    await expect(encabezado).not.toHaveAttribute("aria-invalid", "true");
    await expect(f.getByRole("textbox", { name: "Ejemplo del dato del encabezado" })).toHaveAccessibleDescription(/Falta el ejemplo del dato del encabezado/);
    await f.getByRole("combobox", { name: "Encabezado" }).selectOption("IMAGE");
    await expect(f.getByLabel("Archivo del encabezado")).toHaveAccessibleDescription(/Sube la imagen del encabezado/);
    await expect(f.getByRole("textbox", { name: "Mensaje" })).not.toHaveAttribute("aria-invalid", "true");
  });

  test("C35: cerrar con cambios sin guardar pide confirmación; sin cambios, no", async ({ app }) => {
    const conImagen = deMeta({ id: "t_ci", name: "con_imagen", body: "Mira.", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Mira." }], structure: { body: "Mira.", buttons: [], slots: [], headerMedia: "IMAGE", needsMedia: true } });
    await metaFalsa(app, [deMeta(), conImagen]);
    await abrirPlantillas(app);
    const descartar = app.getByRole("dialog", { name: "Descartar cambios" });
    // Sin cambios se cierra de una vez.
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    await expect(formulario(app)).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(formulario(app)).toHaveCount(0);
    await expect(descartar).toHaveCount(0);
    // Con cambios pregunta, y «Seguir editando» conserva lo escrito.
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    await formulario(app).getByRole("textbox", { name: "Mensaje" }).fill("Hola, esto no se debe perder.");
    await app.keyboard.press("Escape");
    await expect(descartar).toBeVisible();
    await descartar.getByRole("button", { name: "Seguir editando" }).click();
    await expect(descartar).toHaveCount(0);
    await expect(formulario(app).getByRole("textbox", { name: "Mensaje" })).toHaveValue("Hola, esto no se debe perder.");
    await formulario(app).getByRole("button", { name: "Cancelar" }).click();
    await descartar.getByRole("button", { name: "Descartar" }).click();
    await expect(formulario(app)).toHaveCount(0);
    // Elegir solo un archivo ya es un cambio.
    await fila(app, "con_imagen").getByRole("button", { name: "Editar con_imagen" }).click();
    await formulario(app, "Editar plantilla").getByLabel("Archivo del encabezado").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await app.keyboard.press("Escape");
    await descartar.getByRole("button", { name: "Descartar" }).click();
    await expect(formulario(app, "Editar plantilla")).toHaveCount(0);
    // Escribir y dejarlo como estaba no es un cambio.
    await app.getByRole("button", { name: "Nueva plantilla" }).click();
    await formulario(app).getByRole("textbox", { name: "Pie" }).fill("Redzilla");
    await formulario(app).getByRole("textbox", { name: "Pie" }).fill("");
    await app.keyboard.press("Escape");
    await expect(formulario(app)).toHaveCount(0);
    await expect(descartar).toHaveCount(0);
    // Al editar pasa igual.
    await fila(app, "pedido_enviado").getByRole("button", { name: "Editar pedido_enviado" }).click();
    const edicion = formulario(app, "Editar plantilla");
    await edicion.getByRole("textbox", { name: "Pie" }).fill("Redzilla");
    await edicion.getByRole("button", { name: "Cerrar" }).click();
    await expect(descartar).toBeVisible();
    await descartar.getByRole("button", { name: "Descartar" }).click();
    await expect(edicion).toHaveCount(0);
  });
});
