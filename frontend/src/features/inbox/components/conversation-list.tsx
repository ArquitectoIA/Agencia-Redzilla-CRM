"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, Check, ListChecks, Search, ShieldBan, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input, Skeleton, Tip } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMembers } from "@/features/team";
import { NuevoContactoDialog } from "@/features/contacts/components/nuevo-contacto-dialog";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { useVista } from "@/features/shell/store/vista.store";
import { cn } from "@/lib/utils";
import { useAccionesEnLote, useConversations, useInboxCounts } from "../hooks/use-inbox";
import { useFiltrosBandeja } from "../hooks/use-filtros-bandeja";
import { ATAJOS, atajoDeTecla, chatVecino } from "../lib/atajos";
import { alternarEtiqueta, alternarIdDelFiltro, etiquetasDelFiltro, idsDelFiltro, VACIO_DE_VISTA } from "../lib/filters";
import { AdministrarEtiquetas } from "./administrar-etiquetas";
import { ColumnaDeFiltros, PanelDeFiltros, type Secciones } from "./panel-de-filtros";
import { FiltrosRapidos } from "./filtros-rapidos";
import { BotonAdministrarEtiquetas, FilaDeFavoritos, SeccionDeAsesores, SeccionDeCanales, SeccionDeEtapas, SeccionDeEtiquetas, SeccionDeEtiquetasDelSistema } from "./secciones-de-filtros";
import { BarraDeLote, BarraSuperiorDeLote } from "./barra-de-lote";
import { MenuConfiguracion } from "./menu-configuracion";
import { ConversationItem } from "./conversation-item";
import { consumirEntradaSinChat } from "@/features/shell/entrada";

export function ConversationList({ activeId }: { activeId?: string }) {
  const account = useActiveAccount();
  const { filtros, consulta, cambiar, esAsesor, permitidas } = useFiltrosBandeja();
  const [nuevoContacto, setNuevoContacto] = useState(false);
  const { data: counts } = useInboxCounts();
  const query = useConversations(filtros);
  const { data: team } = useMembers();
  const { data: tags } = useTags();
  const { data: channels } = useChannels();
  const { data: embudos } = usePipelines();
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
  // Al entrar a la Bandeja en una pantalla grande se abre el chat de arriba (el primero de la lista: un chat fijado va antes que el más reciente), para no ver el
  // panel vacío. Una sola vez por visita: después, ni al buscar ni al cambiar de filtro se abre nada solo. En el celular y la tableta vertical no:
  // allí la lista es la pantalla.
  const yaAbrioElPrimero = useRef(false);
  const primeroDeLaLista = items[0]?.id;
  useEffect(() => {
    if (yaAbrioElPrimero.current || !query.isSuccess) return;
    yaAbrioElPrimero.current = true;
    // Al llegar por el inicio de sesión o por un cambio de cuenta, la Bandeja se abre sin ningún chat elegido.
    if (consumirEntradaSinChat()) return;
    // Solo al entrar «limpio»: si la dirección trae algo (una búsqueda, una vista, Archivadas, Bloqueados…), es una lista
    // elegida a propósito y no se abre nada solo.
    if (activeId || window.location.search || !primeroDeLaLista || !window.matchMedia("(min-width: 1024px)").matches) return;
    router.replace(`/bandeja/${primeroDeLaLista}${consulta ? `?${consulta}` : ""}`);
  }, [query.isSuccess, activeId, primeroDeLaLista, consulta, router]);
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
        if (activeId && puedeActuar && !lote.isPending) lote.mutate({ accion: { tipo: filtros.archived ? "desarchivar" : "archivar" }, chats: [{ id: activeId, personId: "" }] });
        return;
      }
      const destino = chatVecino(items.map((c) => c.id), activeId, accion === "siguiente" ? 1 : -1);
      if (destino && destino !== activeId) router.push(consulta ? `/bandeja/${destino}?${consulta}` : `/bandeja/${destino}`);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });
  const filtrosAvanzados = [filtros.channelId, filtros.assigneeId, filtros.tagId, filtros.stageId, filtros.favorite].filter(Boolean).length;
  const etiquetasElegidas = etiquetasDelFiltro(filtros.tagId);
  const nombreDeLaLista = filtros.favorite ? "Favoritos" : etiquetasElegidas.length > 1 ? `${etiquetasElegidas.length} etiquetas` : etiquetasElegidas.length === 1 ? tags?.find((t) => t.id === etiquetasElegidas[0])?.name : undefined;
  const hayFiltros = filtrosAvanzados > 0 || !!filtros.search;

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

  // Desde 1280 px los filtros van en una columna fija a la izquierda; por debajo, en el desplegable «Filtrando por».
  const hayColumna = useMediaQuery(ANCHO.columna);
  // Con un chat abierto y su ficha desplegada en pantallas que no son amplias (menos de 1536 px), la columna se esconde para que el chat no
  // quede angosto; los filtros pasan al desplegable de la lista, como en pantallas más chicas. Al cerrar la ficha, vuelve la columna.
  const fichaAbierta = useVista((s) => s.ficha) ?? false;
  const pantallaAmplia = useMediaQuery("(min-width: 1536px)");
  const conColumna = hayColumna && !(!!activeId && fichaAbierta && !pantallaAmplia);
  // «Todas» es volver al punto de partida: además de la vista, suelta asesores, etiquetas, favoritos y canales (la búsqueda se queda).
  const soltarFiltros = { assigneeId: undefined, tagId: undefined, stageId: undefined, favorite: undefined, channelId: undefined };
  const [administrandoEtiquetas, setAdministrandoEtiquetas] = useState(false);
  const puedeAdministrarEtiquetas = !!account && ["OWNER", "ADMIN", "MANAGER"].includes(account.role);
  // Las etiquetas del sistema van en su sección; el resto, en «Etiquetas». Las dos usan el mismo filtro (varias a la vez, «cualquiera»).
  const normales = tags?.filter((t) => !t.systemKey);
  const delSistema = tags?.filter((t) => !!t.systemKey);
  const idsDelSistema = new Set((delSistema ?? []).map((t) => t.id));
  const alternarEtiquetaDelFiltro = (id: string) =>
    cambiar({ tagId: alternarEtiqueta(filtros.favorite ? undefined : (new URLSearchParams(window.location.search).get("etiqueta") ?? undefined), id), favorite: undefined });
  const quitarEtiquetas = (esDelGrupo: (id: string) => boolean) => {
    // Igual que al marcar: se parte de lo que dice la barra de direcciones, no de la última pantalla pintada.
    const resto = etiquetasDelFiltro(new URLSearchParams(window.location.search).get("etiqueta") ?? undefined).filter((id) => !esDelGrupo(id));
    cambiar({ tagId: resto.length ? resto.join(",") : undefined });
  };
  const secciones: Secciones = {
    favoritos: <FilaDeFavoritos activa={!!filtros.favorite} onClick={() => cambiar({ favorite: filtros.favorite ? undefined : true, tagId: undefined })} />,
    // Un asesor solo ve lo suyo y no filtra por responsable.
    asesores: esAsesor ? null : (
      <SeccionDeAsesores
        miembros={team?.members ?? []}
        elegidos={idsDelFiltro(filtros.assigneeId)}
        onAlternar={(id) => cambiar((actuales) => ({ assigneeId: alternarIdDelFiltro(actuales.assigneeId, id) }))}
        onQuitar={() => cambiar({ assigneeId: undefined })}
      />
    ),
    etiquetas: (
      <SeccionDeEtiquetas
        etiquetas={normales}
        elegidas={etiquetasElegidas.filter((id) => !idsDelSistema.has(id))}
        onAlternar={alternarEtiquetaDelFiltro}
        onQuitar={() => quitarEtiquetas((id) => !idsDelSistema.has(id))}
      />
    ),
    sistema: (
      <SeccionDeEtiquetasDelSistema
        etiquetas={delSistema}
        elegidas={etiquetasElegidas.filter((id) => idsDelSistema.has(id))}
        onAlternar={alternarEtiquetaDelFiltro}
        onQuitar={() => quitarEtiquetas((id) => idsDelSistema.has(id))}
      />
    ),
    etapas: (
      <SeccionDeEtapas
        embudos={embudos}
        elegidas={idsDelFiltro(filtros.stageId)}
        onAlternar={(id) => cambiar((actuales) => ({ stageId: alternarIdDelFiltro(actuales.stageId, id) }))}
        onQuitar={() => cambiar({ stageId: undefined })}
      />
    ),
    canales: (
      <SeccionDeCanales
        canales={channels ?? []}
        elegidos={idsDelFiltro(filtros.channelId)}
        onAlternar={(id) => cambiar((actuales) => ({ channelId: alternarIdDelFiltro(actuales.channelId, id) }))}
        onQuitar={() => cambiar({ channelId: undefined })}
      />
    ),
  };

  const quitarFiltros = { channelId: undefined, assigneeId: undefined, tagId: undefined, stageId: undefined, favorite: undefined, search: undefined };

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
    <>
    {conColumna ? (
      <ColumnaDeFiltros
        vista={filtros.view}
        permitidas={permitidas}
        conteo={counts}
        aparte={filtros.archived ? "archivadas" : filtros.blocked ? "bloqueados" : undefined}
        onElegir={(v) => cambiar({ view: v, archived: undefined, blocked: undefined, ...(v === "all" ? soltarFiltros : {}) })}
        onArchivadas={() => cambiar({ archived: true, blocked: undefined })}
        onBloqueados={() => cambiar({ blocked: true, archived: undefined })}
        secciones={secciones}
      />
    ) : null}
    {puedeAdministrarEtiquetas ? <AdministrarEtiquetas open={administrandoEtiquetas} onOpenChange={setAdministrandoEtiquetas} /> : null}
    <section className="flex h-full w-full flex-col border-r border-border bg-surface lg:w-[400px] lg:shrink-0 xl:w-[340px] 2xl:w-[400px]">
      <header className="space-y-3 px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="sr-only">Bandeja</h1>
          <div className="flex items-center gap-1.5">
            {puedeAdministrarEtiquetas ? <BotonAdministrarEtiquetas onClick={() => setAdministrandoEtiquetas(true)} /> : null}
            {puedeElegir ? (
              <Tip content={seleccionando ? "Terminar de elegir chats" : "Marca varios chats para archivarlos, fijarlos, etiquetarlos o asignarlos a la vez"}>
                <Button
                  variant={seleccionando ? "subtle" : "secondary"}
                  size="sm"
                  onClick={() => (seleccionando ? salirDeSeleccion() : empezarASeleccionar())}
                  aria-label="Elegir varios chats"
                  aria-pressed={seleccionando}
                  className={cn("gap-1.5 px-2.5", seleccionando && "border-success/60 bg-success/15 text-success")}
                >
                  {seleccionando ? <Check /> : <ListChecks />}
                  {seleccionando ? "Listo" : "Elegir"}
                </Button>
              </Tip>
            ) : null}
            <MenuConfiguracion />
          </div>
          <div className="flex items-center">
            {account && account.role !== "VIEWER" ? (
              <Tip content="Añadir contacto">
                <Button variant="primary" size="sm" onClick={() => setNuevoContacto(true)} aria-label="Añadir contacto" className="ml-1 gap-1.5 px-2.5 shadow-sm">
                  <UserPlus />
                  <span className="hidden min-[420px]:inline xl:hidden">Añadir</span>
                </Button>
              </Tip>
            ) : null}
          </div>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input ref={campoDeBusqueda} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, @usuario, teléfono o mensaje" className="h-9 bg-surface-2 pl-9 shadow-none" />
        </div>
        {!conColumna && (filtros.archived || filtros.blocked) ? (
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
        {conColumna || filtros.archived || filtros.blocked ? null : (
          <FiltrosRapidos
            vista={filtros.view}
            permitidas={permitidas}
            conteo={counts}
            favoritos={!!filtros.favorite}
            hayListaActiva={filtrosAvanzados > 0}
            onVista={(v) => cambiar({ view: v, ...(v === "all" ? soltarFiltros : { favorite: undefined }) })}
            onFavoritos={() => cambiar(filtros.favorite ? { favorite: undefined } : { favorite: true, tagId: undefined, view: permitidas.includes("all") ? "all" : "mine" })}
          />
        )}
        {conColumna || filtros.archived || filtros.blocked ? null : (
          <PanelDeFiltros
            vista={filtros.view}
            permitidas={permitidas}
            conteo={counts}
            listaActiva={nombreDeLaLista}
            onElegir={(v) => cambiar({ view: v, ...(v === "all" ? soltarFiltros : {}) })}
            onArchivadas={() => cambiar({ archived: true })}
            onBloqueados={() => cambiar({ blocked: true })}
            secciones={secciones}
          />
        )}
      </header>
      {seleccionando ? (
        <BarraSuperiorDeLote
          elegidos={elegidosVigentes.length}
          visibles={idsVisibles.length}
          onTodos={() => setEleccion({ clave: consulta, activa: true, ids: new Set(idsVisibles) })}
          onNinguno={() => setEleccion({ clave: consulta, activa: true, ids: new Set() })}
          onCancelar={salirDeSeleccion}
        />
      ) : null}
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
                seleccion={seleccionando ? { marcada: elegidos.has(c.id), alternar: () => alternarChat(c.id) } : undefined}
              />
            ))}
            {/* Hueco al final en celular y tableta vertical: el botón de ayuda flota ahí y taparía la hora del último chat. */}
            <div aria-hidden className="h-16 shrink-0 lg:hidden" />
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
          archivadas={!!filtros.archived}
          ocupada={lote.isPending}
          puedeAsignarse={!!account}
          onAccion={(accion) =>
            lote.mutate(
              { accion, chats: items.filter((c) => elegidos.has(c.id)).map((c) => ({ id: c.id, personId: c.person.id })) },
              { onSuccess: salirDeSeleccion },
            )
          }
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
      <NuevoContactoDialog open={nuevoContacto} onOpenChange={setNuevoContacto} />
    </section>
    </>
  );
}
