import type { InboxFilters, InboxView } from "../types";

/**
 * La dirección (URL) es la fuente de verdad de la lista de la Bandeja: vista, filtros, búsqueda y orden.
 * Así el botón «atrás», recargar y los enlaces directos conservan lo que la persona estaba viendo.
 * Este módulo solo lee y escribe esa dirección; no usa React.
 */

/** Nombre de cada vista en la dirección (en español, legible al compartir el enlace). */
export const SLUG_DE_VISTA: Record<InboxView, string> = {
  all: "todas",
  unread: "no-leidas",
  unanswered: "sin-responder",
  mine: "mias",
  unassigned: "sin-asignar",
  overdue: "vencidas",
  bot: "con-ia",
  handoff: "requiere-asesor",
};

const VISTA_DE_SLUG = Object.fromEntries(Object.entries(SLUG_DE_VISTA).map(([vista, slug]) => [slug, vista])) as Record<string, InboxView>;

/** Lo mínimo que se necesita de los parámetros: sirve `URLSearchParams` y el de `useSearchParams`. */
interface Parametros {
  get(nombre: string): string | null;
}

/**
 * Lee los filtros de la dirección. Una vista desconocida, o que el rol no tiene (el asesor no tiene «Todas»),
 * cae en la vista por defecto; un texto vacío se ignora.
 */
export function leerFiltros(params: Parametros, vistaPorDefecto: InboxView, permitidas: readonly InboxView[]): InboxFilters {
  const slug = params.get("vista");
  const pedida = slug ? VISTA_DE_SLUG[slug] : undefined;
  const filtros: InboxFilters = {
    view: pedida && permitidas.includes(pedida) ? pedida : vistaPorDefecto,
    sort: params.get("orden") === "sla" ? "sla" : "recent",
  };
  const canal = params.get("canal");
  const responsable = params.get("responsable");
  const etiqueta = params.get("etiqueta");
  const embudo = params.get("embudo");
  const etapa = params.get("etapa");
  const texto = params.get("q")?.trim();
  if (canal) filtros.channelId = canal;
  if (responsable) filtros.assigneeId = responsable;
  if (etiqueta) filtros.tagId = etiqueta;
  if (embudo) filtros.pipelineId = embudo;
  if (etapa) filtros.stageId = etapa;
  if (texto) filtros.search = texto;
  if (params.get("favoritos") === "1") filtros.favorite = true;
  if (params.get("archivadas") === "1") filtros.archived = true;
  else if (params.get("bloqueados") === "1") filtros.blocked = true;
  return filtros;
}

/**
 * Escribe los filtros como cadena de consulta (sin el «?»). La vista y el orden por defecto no se escriben,
 * para que la dirección quede limpia, y el orden de los parámetros es siempre el mismo.
 */
export function escribirFiltros(filtros: InboxFilters, vistaPorDefecto: InboxView): string {
  const params = new URLSearchParams();
  if (filtros.view !== vistaPorDefecto) params.set("vista", SLUG_DE_VISTA[filtros.view]);
  if (filtros.channelId) params.set("canal", filtros.channelId);
  if (filtros.assigneeId) params.set("responsable", filtros.assigneeId);
  if (filtros.tagId) params.set("etiqueta", filtros.tagId);
  if (filtros.pipelineId) params.set("embudo", filtros.pipelineId);
  if (filtros.stageId) params.set("etapa", filtros.stageId);
  const texto = filtros.search?.trim();
  if (texto) params.set("q", texto);
  if (filtros.sort === "sla") params.set("orden", "sla");
  if (filtros.favorite) params.set("favoritos", "1");
  if (filtros.archived) params.set("archivadas", "1");
  else if (filtros.blocked) params.set("bloqueados", "1");
  return params.toString();
}

/** Vistas que ve cada rol, en el orden en que se muestran. */
export const VISTAS_EQUIPO: InboxView[] = ["all", "unread", "unanswered", "mine", "unassigned", "handoff", "overdue", "bot"];
export const VISTAS_ASESOR: InboxView[] = ["unread", "unanswered", "mine", "handoff", "overdue"];

/** Cómo se agrupan las vistas en el panel «Filtrando por»: lo que pide acción, y cómo se reparte el trabajo. */
export const GRUPOS_DE_VISTAS: { titulo: string; vistas: InboxView[] }[] = [
  { titulo: "Atención", vistas: ["unanswered", "unread", "handoff", "overdue"] },
  { titulo: "Reparto", vistas: ["mine", "unassigned", "bot"] },
];

/** Los grupos con solo las vistas que ese rol puede ver (sin grupos vacíos). */
export function gruposPara(permitidas: readonly InboxView[]) {
  return GRUPOS_DE_VISTAS.map((g) => ({ titulo: g.titulo, vistas: g.vistas.filter((v) => permitidas.includes(v)) })).filter((g) => g.vistas.length > 0);
}

/** Qué dice la lista cuando una vista está vacía, nombrando la vista. */
export const VACIO_DE_VISTA: Record<InboxView, { titulo: string; descripcion?: string }> = {
  unanswered: { titulo: "No hay chats sin responder", descripcion: "Respondiste a todos. El agente de IA sigue atendiendo los chats nuevos." },
  unread: { titulo: "No hay chats sin leer" },
  mine: { titulo: "No tienes chats asignados", descripcion: "Cuando te asignen o tomes uno, aparecerá aquí." },
  unassigned: { titulo: "No hay chats sin asignar" },
  overdue: { titulo: "No hay chats vencidos", descripcion: "Todos están dentro de su plazo." },
  handoff: { titulo: "Ningún chat espera a un asesor", descripcion: "Cuando la IA le pase un chat a una persona, aparecerá aquí." },
  bot: { titulo: "La IA no está atendiendo ningún chat" },
  all: { titulo: "Todavía no hay conversaciones", descripcion: "Cuando un cliente escriba, aparecerá aquí." },
};

/** Canales, responsables y embudos se guardan igual que las etiquetas: una o varias ids separadas por coma. */
export const idsDelFiltro = (valor: string | undefined): string[] => etiquetasDelFiltro(valor);
export const alternarIdDelFiltro = (valor: string | undefined, id: string): string | undefined => alternarEtiqueta(valor, id);

/** El filtro de etiquetas guarda una o varias ids separadas por coma («a,b»); esto las devuelve como lista. */
export function etiquetasDelFiltro(tagId: string | undefined): string[] {
  return (tagId ?? "").split(",").map((id) => id.trim()).filter(Boolean);
}

/** Marca o desmarca una etiqueta en el filtro. Sin ninguna marcada devuelve `undefined` (sin filtro). */
export function alternarEtiqueta(tagId: string | undefined, id: string): string | undefined {
  const actuales = etiquetasDelFiltro(tagId);
  const nuevas = actuales.includes(id) ? actuales.filter((x) => x !== id) : [...actuales, id];
  return nuevas.length ? nuevas.join(",") : undefined;
}
