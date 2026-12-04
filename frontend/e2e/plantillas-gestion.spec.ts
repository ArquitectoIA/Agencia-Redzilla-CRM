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
      ...(media ? { headerMedia: media, ...(conArchivo ? {} : { needsMedia: true, unsupported: "Falta subir el archivo del encabezado" }) } : {}),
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
      const nueva = deMeta({ id: `t_${lista.length + 1}`, metaId: "999", name: datos!.name, language: datos!.language, category: datos!.category, status: "PENDING", body: datos!.body, components: [], structure: estructura(datos!, Boolean(archivo)), media: ficha(archivo) });
      lista = [...lista, nueva];
      return route.fulfill({ status: 201, json: nueva });
    }
    if (ruta.endsWith("/usage")) return route.fulfill({ json: opciones.uso ?? { automations: 0, reminders: 0 } });
    if (ruta.endsWith("/media") && metodo === "GET") return route.fulfill({ contentType: "image/png", body: PNG });
    if (ruta.endsWith("/media") && metodo === "PUT") {
      const { archivo } = registrar();
      lista = lista.map((t) => (t.id === id ? { ...t, media: ficha(archivo), structure: { ...(t.structure as object), needsMedia: undefined, unsupported: undefined } } : t));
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

  test("B8 y B9: con imagen exige el archivo, lo muestra en la vista previa y lo manda", async ({ app }) => {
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
    expect(enviados[0]).toMatchObject({ metodo: "POST", archivo: "catalogo.png", datos: { name: "catalogo", header: { type: "IMAGE" }, body: "Mira nuestro catálogo.", examples: [], buttons: [] } });
    await expect(fila(app, "catalogo")).toContainText("Con imagen");
    await expect(fila(app, "catalogo")).toContainText("Archivo: catalogo.png");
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

  test("B13: a una plantilla traída de Meta con imagen se le sube el archivo que falta", async ({ app }) => {
    const sinArchivo = deMeta({ id: "t_img", name: "oferta_con_imagen", body: "Mira", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Mira" }], structure: { body: "Mira", buttons: [], slots: [], headerMedia: "IMAGE", needsMedia: true, unsupported: "Falta subir el archivo del encabezado" } });
    const enviados = await metaFalsa(app, [sinArchivo]);
    await abrirPlantillas(app);
    const oferta = fila(app, "oferta_con_imagen");
    await expect(oferta).toContainText("Falta el archivo");
    await oferta.getByLabel("Subir archivo de oferta_con_imagen").setInputFiles({ name: "oferta.png", mimeType: "image/png", buffer: PNG });
    await expect(oferta).toContainText("Archivo: oferta.png");
    await expect(oferta).not.toContainText("Falta el archivo");
    expect(enviados).toEqual([{ metodo: "PUT", ruta: "/t_img/media", archivo: "oferta.png", datos: null }]);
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
    await expect(fila(app, "seguimiento_general").getByRole("button")).toHaveCount(0);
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

test.describe("Plantilla con imagen en la conversación", () => {
  test("B11: se ve la imagen antes de enviar y queda en el chat con su texto", async ({ app }) => {
    const conImagen = deMeta({ id: "t_img", name: "oferta_con_imagen", body: "Hola {{1}}, mira la oferta.", media: { kind: "IMAGE", mimeType: "image/png", fileName: "oferta.png", sizeBytes: PNG.length }, structure: { body: "Hola {{1}}, mira la oferta.", buttons: [], slots: [{ key: "body.1", component: "body", name: "1" }], headerMedia: "IMAGE" } });
    await metaFalsa(app, [conImagen]);
    await app.route("**/api/conversations/*/templates", (route) => route.fulfill({ json: [conImagen] }));
    await app.route(/\/api\/conversations\/[^/]+\/messages\/e2e_con_imagen\/media/, (route) => route.fulfill({ contentType: "image/png", body: PNG }));
    const enviados: unknown[] = [];
    await app.route("**/api/conversations/*/messages", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      enviados.push(route.request().postDataJSON());
      const conversationId = new URL(route.request().url()).pathname.split("/").at(-2);
      await route.fulfill({ status: 201, json: { id: "e2e_con_imagen", conversationId, direction: "OUTBOUND", senderType: "USER", senderUserId: null, type: "TEMPLATE", body: "Hola Carlos, mira la oferta.", mediaUrl: null, templateName: "oferta_con_imagen", status: "SENT", error: null, aiModel: null, createdAt: new Date().toISOString(), reactions: [], attachment: { id: "a1", kind: "IMAGE", mimeType: "image/png", fileName: "oferta.png" } } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await app.getByRole("button", { name: "Plantillas" }).click();
    const selector = app.getByRole("dialog", { name: "Plantillas" });
    await expect(selector.getByRole("button", { name: /oferta_con_imagen/ })).toContainText("Con imagen");
    await selector.getByRole("button", { name: /oferta_con_imagen/ }).click();
    await expect(selector.getByRole("img", { name: "Imagen de la plantilla" })).toBeVisible();
    expect(await selector.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await selector.getByRole("button", { name: "Enviar plantilla" }).click();
    await expect(selector).toBeHidden();
    expect(enviados).toEqual([{ type: "TEMPLATE", templateId: "t_img", values: { "body.1": "Carlos" }, clientId: expect.any(String) }]);
    await expect(app.getByRole("main").getByRole("img", { name: "Hola Carlos, mira la oferta." })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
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
