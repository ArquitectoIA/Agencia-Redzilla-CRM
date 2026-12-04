"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowDownWideNarrow, ArrowLeft, Check, ChevronDown, ChevronRight, FlaskConical, ImagePlus, ListChecks, Palette, Rows3, Search, ShieldBan, SlidersHorizontal, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input, Select, Skeleton, Tip } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger, Popover } from "@/components/ui/overlays";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMemberMap, useMembers } from "@/features/team";
import { DENSIDADES, FONDOS, useVista } from "@/features/shell/store/vista.store";
import { NuevoContactoDialog } from "@/features/contacts/components/nuevo-contacto-dialog";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { reducirImagen } from "@/lib/reducir-imagen";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useAccionesEnLote, useConversations, useInboxCounts } from "../hooks/use-inbox";
import { useFiltrosBandeja } from "../hooks/use-filtros-bandeja";
import { ATAJOS, atajoDeTecla, chatVecino } from "../lib/atajos";
import { alternarEtiqueta, etiquetasDelFiltro, VACIO_DE_VISTA, VISTAS_PRINCIPALES_ASESOR, VISTAS_PRINCIPALES_EQUIPO } from "../lib/filters";
import { VIEW_LABEL, type InboxView } from "../types";
import { BarraDeListas } from "./barra-de-listas";
import { BarraDeLote } from "./barra-de-lote";
import { InterruptorSilencio } from "./interruptor-silencio";
import { ConversationItem } from "./conversation-item";
import { VistasGuardadas } from "./vistas-guardadas";
import { SimulatorDialog } from "./simulator-dialog";

/** Botón de vista. Marcado con `aria-pressed` para que se distinga también sin mirar el color. */
function Chip({ activo, onClick, children, ...rest }: { activo: boolean; onClick?: () => void; children: ReactNode } & Omit<React.ComponentProps<"button">, "onClick" | "children">) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      {...rest}
      className={cn(
        "flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition",
        activo ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function ConversationList({ activeId }: { activeId?: string }) {
  const account = useActiveAccount();
  const { filtros, consulta, cambiar, aplicar, esAsesor, permitidas } = useFiltrosBandeja();
  const densidad = useVista((s) => s.densidad);
  const setDensidad = useVista((s) => s.setDensidad);
  const fondo = useVista((s) => s.fondo);
  const setFondo = useVista((s) => s.setFondo);
  const fondoPropio = useVista((s) => s.fondoPropio);
  const setFondoPropio = useVista((s) => s.setFondoPropio);
  const fondoBrillo = useVista((s) => s.fondoBrillo);
  const setFondoBrillo = useVista((s) => s.setFondoBrillo);
  const selectorDeFondo = useRef<HTMLInputElement>(null);
  const subirFondo = async (archivo?: File) => {
    if (!archivo) return;
    try {
      setFondoPropio(await reducirImagen(archivo));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo usar esa imagen");
    }
  };
  const [simOpen, setSimOpen] = useState(false);
  const [nuevoContacto, setNuevoContacto] = useState(false);
  const { data: counts } = useInboxCounts();
  const query = useConversations(filtros);
  const members = useMemberMap();
  const { data: team } = useMembers();
  const { data: tags } = useTags();
  const { data: channels } = useChannels();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  // Elegir varios chats para actuar sobre todos a la vez. Se sale al cambiar de vista o de filtro, al terminar y con Escape.
  const lote = useAccionesEnLote();
  // La elección recuerda en qué vista se hizo: al cambiar de vista o de filtro deja de valer sola.
  const [eleccion, setEleccion] = useState<{ clave: string; activa: boolean; ids: Set<string> }>({ clave: consulta, activa: false, ids: new Set() });
  const vigente = eleccion.clave === consulta;
  const seleccionando = vigente && eleccion.activa;
  const elegidos = vigente ? eleccion.ids : new Set<string>();
  const salirDeSeleccion = () => setEleccion({ clave: consulta, activa: false, ids: new Set() });
  const empezarASeleccionar = () => setEleccion({ clave: consulta, activa: true, ids: new Set() });
  const puedeElegir = !!account && account.role !== "VIEWER" && !filtros.blocked;
  useEffect(() => {
    if (!seleccionando) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEleccion({ clave: consulta, activa: false, ids: new Set() });
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [seleccionando, consulta]);
  const idsVisibles = items.map((c) => c.id);
  const elegidosVigentes = idsVisibles.filter((id) => elegidos.has(id));
  const alternarChat = (id: string) => {
    const siguientes = new Set(elegidos);
    if (!siguientes.delete(id)) siguientes.add(id);
    setEleccion({ clave: consulta, activa: true, ids: siguientes });
  };
  // Atajos de teclado: solo cuando el foco no está en un campo de texto.
  const router = useRouter();
  const campoDeBusqueda = useRef<HTMLInputElement>(null);
  const [ayuda, setAyuda] = useState(false);
  const puedeActuar = !!account && account.role !== "VIEWER";
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      const escribiendo = !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || !!el.closest("[role=dialog]"));
      const accion = atajoDeTecla({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, escribiendo });
      if (!accion) return;
      e.preventDefault();
      if (accion === "ayuda") return setAyuda(true);
      if (accion === "buscar") return campoDeBusqueda.current?.focus();
      if (accion === "archivar") {
        if (activeId && puedeActuar && !lote.isPending) lote.mutate({ accion: filtros.archived ? "desarchivar" : "archivar", ids: [activeId] });
        return;
      }
      const destino = chatVecino(items.map((c) => c.id), activeId, accion === "siguiente" ? 1 : -1);
      if (destino && destino !== activeId) router.push(consulta ? `/bandeja/${destino}?${consulta}` : `/bandeja/${destino}`);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });
  const principales = esAsesor ? VISTAS_PRINCIPALES_ASESOR : VISTAS_PRINCIPALES_EQUIPO;
  const secundarias = permitidas.filter((v) => !principales.includes(v));
  const secundariaActiva = secundarias.includes(filtros.view);
  const filtrosAvanzados = [filtros.channelId, filtros.assigneeId, filtros.tagId, filtros.favorite].filter(Boolean).length;
  const hayFiltros = filtrosAvanzados > 0 || !!filtros.search;
  const canSimulate = account && ["OWNER", "ADMIN", "MANAGER"].includes(account.role);

  // Búsqueda: se escribe sin demora y pasa a la dirección a los 300 ms. `ultimoEnviado` evita pisar lo que se sigue
  // escribiendo cuando la dirección responde, y deja entrar los cambios de afuera (atrás, «Limpiar filtros»).
  const [texto, setTexto] = useState(filtros.search ?? "");
  const ultimoEnviado = useRef(filtros.search ?? "");
  useEffect(() => {
    const enLaDireccion = filtros.search ?? "";
    if (enLaDireccion !== ultimoEnviado.current) {
      ultimoEnviado.current = enLaDireccion;
      setTexto(enLaDireccion);
    }
  }, [filtros.search]);
  useEffect(() => {
    const espera = setTimeout(() => {
      const limpio = texto.trim();
      if (limpio !== ultimoEnviado.current) {
        ultimoEnviado.current = limpio;
        cambiar({ search: limpio || undefined });
      }
    }, 300);
    return () => clearTimeout(espera);
  }, [texto, cambiar]);

  // Posición de la lista: se recuerda para cuando vuelve a mostrarse (en móvil se oculta al abrir un chat y el
  // navegador la reinicia) y vuelve al principio cuando la persona cambia de vista o de filtro.
  const scrollRef = useRef<HTMLDivElement>(null);
  const posicion = useRef(0);
  const claveDeVista = consulta;
  const claveAnterior = useRef(claveDeVista);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (claveAnterior.current !== claveDeVista) {
      claveAnterior.current = claveDeVista;
      posicion.current = 0;
      el.scrollTop = 0;
    } else if (!activeId) {
      el.scrollTop = posicion.current;
    }
  }, [claveDeVista, activeId]);

  const quitarFiltros = { channelId: undefined, assigneeId: undefined, tagId: undefined, favorite: undefined, search: undefined };
  const contador = (v: InboxView) => (counts && counts[v] > 0 && v !== "all" ? counts[v] : 0);
  const conContador = (v: InboxView, activo: boolean) =>
    contador(v) ? <span className={cn("tabular text-[11px]", activo ? "text-background/70" : v === "overdue" ? "text-danger" : "text-foreground/60")}>{contador(v)}</span> : null;

  const vacio = filtros.search
    ? { titulo: `Nada coincide con «${filtros.search}»`, descripcion: "Prueba con otra palabra del nombre, el teléfono o el mensaje." }
    : filtrosAvanzados
      ? { titulo: "Ningún chat cumple estos filtros", descripcion: "Quita alguno para ver más conversaciones." }
      : filtros.blocked
        ? { titulo: "No tienes contactos bloqueados", descripcion: "Los contactos que bloquees aparecerán aquí, con la opción de desbloquearlos desde el menú ⋯ del chat." }
        : filtros.archived
          ? { titulo: "No tienes chats archivados", descripcion: "Los chats que archives aparecerán aquí. Si el cliente escribe de nuevo, vuelven solos a la bandeja." }
          : VACIO_DE_VISTA[filtros.view];

  return (
    <section className="flex h-full w-full flex-col border-r border-border bg-surface md:w-[360px] md:shrink-0 lg:w-[400px] xl:w-[440px]">
      <header className="space-y-3 px-4 pt-4 pb-3">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-xl font-bold">Bandeja</h1>
          <div className="flex items-center gap-1">
            <InterruptorSilencio />
            {account && account.role !== "VIEWER" ? (
              <Tip content="Añadir contacto">
                <Button variant="ghost" size="icon-sm" onClick={() => setNuevoContacto(true)} aria-label="Añadir contacto" className="text-success hover:text-success">
                  <UserPlus />
                </Button>
              </Tip>
            ) : null}
            {puedeElegir ? (
              <Tip content={seleccionando ? "Dejar de elegir" : "Elegir varios chats"}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => (seleccionando ? salirDeSeleccion() : empezarASeleccionar())}
                  aria-label="Elegir varios chats"
                  aria-pressed={seleccionando}
                  className={cn(seleccionando && "bg-success/15 text-success")}
                >
                  <ListChecks />
                </Button>
              </Tip>
            ) : null}
            {canSimulate ? (
              <Tip content="Simular un mensaje entrante (demo)">
                <Button variant="ghost" size="icon-sm" onClick={() => setSimOpen(true)} aria-label="Simulador">
                  <FlaskConical />
                </Button>
              </Tip>
            ) : null}
            <DropdownMenu>
              <Tip content="Fondo del chat">
                <DropdownTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Fondo del chat">
                    <Palette />
                  </Button>
                </DropdownTrigger>
              </Tip>
              <DropdownContent align="end">
                {FONDOS.map((f) => (
                  <DropdownItem key={f.id} onSelect={() => setFondo(f.id)}>
                    {f.nombre}
                    {fondo === f.id ? <Check className="ml-auto !text-brand" /> : null}
                  </DropdownItem>
                ))}
                <DropdownItem onSelect={() => (fondoPropio ? setFondo("propio") : selectorDeFondo.current?.click())}>
                  Mi imagen
                  {fondo === "propio" ? <Check className="ml-auto !text-brand" /> : null}
                </DropdownItem>
                <DropdownItem onSelect={() => selectorDeFondo.current?.click()}>
                  <ImagePlus /> {fondoPropio ? "Cambiar mi imagen…" : "Subir mi imagen…"}
                </DropdownItem>
                {fondoPropio ? (
                  // Control deslizante dentro del menú: se detienen los eventos para que no cierre ni mueva el foco del menú.
                  <div className="px-3 py-2" onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>Aclarar</span>
                      <span>Oscurecer</span>
                    </div>
                    <input
                      type="range"
                      min={-70}
                      max={70}
                      step={5}
                      value={fondoBrillo}
                      onChange={(e) => setFondoBrillo(Number(e.target.value))}
                      aria-label="Aclarar u oscurecer mi imagen"
                      className="mt-1 w-44 accent-[var(--brand)]"
                    />
                  </div>
                ) : null}
                {fondoPropio ? (
                  <DropdownItem onSelect={() => setFondoPropio(null)}>
                    <Trash2 /> Quitar mi imagen
                  </DropdownItem>
                ) : null}
              </DropdownContent>
            </DropdownMenu>
            <input
              ref={selectorDeFondo}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Subir imagen de fondo"
              onChange={(e) => {
                void subirFondo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <DropdownMenu>
              <Tip content="Densidad de la lista">
                <DropdownTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Densidad de la lista">
                    <Rows3 />
                  </Button>
                </DropdownTrigger>
              </Tip>
              <DropdownContent align="end">
                {DENSIDADES.map((d) => (
                  <DropdownItem key={d.id} onSelect={() => setDensidad(d.id)}>
                    <span className="flex flex-col">
                      <span>{d.nombre}</span>
                      <span className="text-xs text-muted">{d.detalle}</span>
                    </span>
                    {densidad === d.id ? <Check className="ml-auto !text-brand" /> : null}
                  </DropdownItem>
                ))}
              </DropdownContent>
            </DropdownMenu>
            <Tip content={filtros.sort === "sla" ? "Orden: por vencimiento" : "Orden: más recientes"}>
              <Button variant={filtros.sort === "sla" ? "subtle" : "ghost"} size="icon-sm" onClick={() => cambiar({ sort: filtros.sort === "sla" ? "recent" : "sla" })} aria-label="Cambiar orden">
                <ArrowDownWideNarrow />
              </Button>
            </Tip>
            <VistasGuardadas consulta={consulta} onAplicar={aplicar} />
            <Popover
              align="end"
              trigger={
                <Button variant={filtrosAvanzados ? "subtle" : "ghost"} size="icon-sm" aria-label="Filtros" className="relative">
                  <SlidersHorizontal />
                  {filtrosAvanzados ? <span className="absolute top-1 right-1 size-2 rounded-full bg-brand" /> : null}
                </Button>
              }
            >
              <div className="space-y-3">
                <p className="text-sm font-semibold">Filtros</p>
                <Select value={filtros.channelId ?? ""} onChange={(e) => cambiar({ channelId: e.target.value || undefined })}>
                  <option value="">Todos los canales y números</option>
                  {channels?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.displayIdentifier ? `· ${c.displayIdentifier}` : ""}
                    </option>
                  ))}
                </Select>
                {!esAsesor ? (
                  <Select value={filtros.assigneeId ?? ""} onChange={(e) => cambiar({ assigneeId: e.target.value || undefined })}>
                    <option value="">Cualquier responsable</option>
                    {team?.members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                ) : null}
                <Select value={filtros.tagId ?? ""} onChange={(e) => cambiar({ tagId: e.target.value || undefined, favorite: undefined })}>
                  <option value="">Cualquier etiqueta</option>
                  {etiquetasDelFiltro(filtros.tagId).length > 1 ? <option value={filtros.tagId}>Varias etiquetas</option> : null}
                  {tags?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
                {filtrosAvanzados ? (
                  <Button variant="link" size="sm" onClick={() => cambiar({ channelId: undefined, assigneeId: undefined, tagId: undefined })}>
                    Limpiar filtros
                  </Button>
                ) : null}
              </div>
            </Popover>
          </div>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input ref={campoDeBusqueda} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, teléfono o mensaje" className="h-9 bg-surface-2 pl-9 shadow-none" />
        </div>
        {filtros.archived || filtros.blocked ? (
          // Vista de archivados o bloqueados: una sola fila para volver a la bandeja (conserva la vista y los filtros que había).
          <button
            type="button"
            onClick={() => cambiar({ archived: undefined, blocked: undefined })}
            className="flex h-8 w-full items-center gap-2 rounded-lg text-[13px] font-semibold text-foreground transition hover:text-brand"
          >
            <ArrowLeft className="size-4" /> Volver a la bandeja
            <span className="ml-auto flex items-center gap-1.5 font-medium text-muted">
              {filtros.blocked ? <ShieldBan className="size-4" /> : <Archive className="size-4" />} {filtros.blocked ? "Bloqueados" : "Archivadas"}
            </span>
          </button>
        ) : null}
        {/* Las vistas se acomodan en filas: nunca obligan a desplazarse de lado. Las principales siempre a la vista, el resto en «Más». */}
        <div role="group" aria-label="Vistas de la bandeja" className={cn("flex flex-wrap gap-1.5", (filtros.archived || filtros.blocked) && "hidden")}>
          {principales.map((v) => {
            const activo = filtros.view === v;
            return (
              <Chip key={v} activo={activo} onClick={() => cambiar({ view: v })}>
                {VIEW_LABEL[v]}
                {conContador(v, activo)}
              </Chip>
            );
          })}
          {secundarias.length ? (
            <DropdownMenu>
              <DropdownTrigger asChild>
                <Chip activo={secundariaActiva}>
                  {secundariaActiva ? VIEW_LABEL[filtros.view] : "Más"}
                  {secundariaActiva ? conContador(filtros.view, true) : null}
                  <ChevronDown className="-mr-1 size-3.5" />
                </Chip>
              </DropdownTrigger>
              <DropdownContent align="start">
                {secundarias.map((v) => (
                  <DropdownItem key={v} onSelect={() => cambiar({ view: v })}>
                    {VIEW_LABEL[v]}
                    {contador(v) ? <span className={cn("ml-auto tabular text-[11px]", v === "overdue" ? "text-danger" : "text-muted")}>{contador(v)}</span> : null}
                  </DropdownItem>
                ))}
              </DropdownContent>
            </DropdownMenu>
          ) : null}
        </div>
        {filtros.archived || filtros.blocked ? null : <BarraDeListas etiquetas={tags} activas={etiquetasDelFiltro(filtros.tagId)} favoritos={!!filtros.favorite} onAlternar={(id) => cambiar({ tagId: alternarEtiqueta(filtros.favorite ? undefined : (new URLSearchParams(window.location.search).get("etiqueta") ?? undefined), id), favorite: undefined })} onTodas={() => cambiar({ tagId: undefined, favorite: undefined })} onFavoritos={() => cambiar({ favorite: true, tagId: undefined })} />}
        {filtros.archived || filtros.blocked ? null : (
          <button
            type="button"
            onClick={() => cambiar({ archived: true })}
            className="flex h-8 w-full items-center gap-2 rounded-lg text-[13px] font-medium text-muted transition hover:text-foreground"
          >
            <Archive className="size-4" /> Archivadas
            {counts && counts.archived > 0 ? (
              // Misma burbuja que el número de «sin leer» de cada chat.
              <span aria-label={`${counts.archived} archivados`} className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white tabular">
                {counts.archived}
              </span>
            ) : null}
            <ChevronRight className={cn("size-4", !(counts && counts.archived > 0) && "ml-auto")} />
          </button>
        )}
        {filtros.archived || filtros.blocked ? null : (
          <button
            type="button"
            onClick={() => cambiar({ blocked: true })}
            className="flex h-8 w-full items-center gap-2 rounded-lg text-[13px] font-medium text-muted transition hover:text-foreground"
          >
            <ShieldBan className="size-4" /> Bloqueados
            {counts && counts.blocked > 0 ? (
              <span aria-label={`${counts.blocked} bloqueados`} className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white tabular">
                {counts.blocked}
              </span>
            ) : null}
            <ChevronRight className={cn("size-4", !(counts && counts.blocked > 0) && "ml-auto")} />
          </button>
        )}
      </header>
      <div
        ref={scrollRef}
        onScroll={(e) => {
          posicion.current = e.currentTarget.scrollTop;
        }}
        className="scroll-thin flex-1 overflow-y-auto"
      >
        {query.isPending ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex gap-3 px-4 py-3">
              <Skeleton className="size-11 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
          ))
        ) : items.length === 0 ? (
          <EmptyState
            compact
            pose="orden"
            title={vacio.titulo}
            description={vacio.descripcion}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {hayFiltros ? (
                  <Button variant="secondary" size="sm" onClick={() => cambiar(quitarFiltros)}>
                    Limpiar filtros
                  </Button>
                ) : null}
                {!filtros.archived && !filtros.blocked && filtros.view !== "all" && permitidas.includes("all") ? (
                  <Button variant="ghost" size="sm" onClick={() => cambiar({ view: "all", ...quitarFiltros })}>
                    Ver todas
                  </Button>
                ) : null}
              </div>
            }
          />
        ) : (
          <>
            {items.map((c) => (
              <ConversationItem
                key={c.id}
                c={c}
                active={c.id === activeId}
                consulta={consulta}
                busqueda={filtros.search}
                archivada={!!filtros.archived}
                assigneeName={c.assigneeId ? members.get(c.assigneeId)?.name : undefined}
                seleccion={seleccionando ? { marcada: elegidos.has(c.id), alternar: () => alternarChat(c.id) } : undefined}
              />
            ))}
            {query.hasNextPage ? (
              <div className="p-3 text-center">
                <Button variant="ghost" size="sm" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>
                  Cargar más
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
      {seleccionando ? (
        <BarraDeLote
          elegidos={elegidosVigentes.length}
          visibles={idsVisibles.length}
          archivadas={!!filtros.archived}
          ocupada={lote.isPending}
          puedeAsignarse={!!account}
          onTodos={() => setEleccion({ clave: consulta, activa: true, ids: new Set(idsVisibles) })}
          onCancelar={salirDeSeleccion}
          onAccion={(accion) => lote.mutate({ accion, ids: elegidosVigentes }, { onSuccess: salirDeSeleccion })}
        />
      ) : null}
      <Dialog open={ayuda} onOpenChange={setAyuda} title="Atajos de teclado" description="Funcionan cuando no estás escribiendo en un campo.">
        <dl className="space-y-2 text-sm">
          {ATAJOS.map((a) => (
            <div key={a.accion} className="flex items-center justify-between gap-4">
              <dt>{a.descripcion}</dt>
              <dd>
                <kbd className="rounded border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs">{a.tecla}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </Dialog>
      {canSimulate ? <SimulatorDialog open={simOpen} onOpenChange={setSimOpen} /> : null}
      <NuevoContactoDialog open={nuevoContacto} onOpenChange={setNuevoContacto} />
    </section>
  );
}
