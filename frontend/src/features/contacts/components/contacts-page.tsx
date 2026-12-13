"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, History, Plus, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Skeleton } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatPhone, timeAgo } from "@/lib/format";
import { useContactMutations, useContacts, useTags } from "../hooks/use-contacts";
import { EtiquetasCelda } from "./etiquetas-celda";
import { ExportarDialog } from "./exportar-dialog";
import { FuentesDialog } from "./fuentes-dialog";
import { ImportarDialog } from "./importar-dialog";
import { NuevoContactoDialog } from "./nuevo-contacto-dialog";
import { AsignadosCelda } from "./asignados-celda";
import { FichaRapida } from "./ficha-rapida";
import { Sheet } from "@/components/ui/sheet";
import { AccionesMasivas } from "./acciones-masivas";
import { ContactProfilePage } from "./contact-profile-page";
import { EstadoSelect, OrigenChip } from "./estado-origen";
import { FiltrosContactos } from "./filtros-contactos";
import { PestanasContactos } from "./pestanas-contactos";
import { DeshacerCarga } from "./deshacer-carga";
import { HistorialDialog } from "./historial-dialog";
import { ResumenContactos } from "./resumen-contactos";
import { cn } from "@/lib/utils";
import { EMPTY_FILTERS, countUserFilters, type ContactFilters } from "../types";

/** Cuántos contactos se ven por página. */
const POR_PAGINA = 50;

export function ContactsPage() {
  const account = useActiveAccount();
  const params = useSearchParams();
  const [filtros, setFiltros] = useState<ContactFilters>(EMPTY_FILTERS);
  // Si se eligió «todos los que coinciden», la acción llega a todo lo filtrado, no solo a lo cargado en pantalla.
  const [todoFiltrado, setTodoFiltrado] = useState(false);
  const [automatica, setAutomatica] = useState(false);
  const [creating, setCreating] = useState(() => params.get("nuevo") === "1");
  // La hoja de vida se abre en un panel lateral, sin salir de la lista. `?c=<id>` la abre directamente.
  const [ficha, setFicha] = useState<string | null>(() => params.get("c"));
  const query = useContacts({ ...filtros, take: POR_PAGINA });
  const total = query.data?.pages[0]?.total;
  const { data: tags } = useTags();
  // Una página a la vez (50 contactos): las que ya se bajaron quedan guardadas para ir y volver sin esperar.
  const [pagina, setPagina] = useState(0);
  const tabla = useRef<HTMLDivElement>(null);
  const paginas = query.data?.pages ?? [];
  const paginaActual = Math.min(pagina, Math.max(paginas.length - 1, 0));
  const items = paginas[paginaActual]?.items ?? [];
  const hayMas = paginaActual < paginas.length - 1 || !!query.hasNextPage;
  const totalPaginas = total != null ? Math.max(1, Math.ceil(total / POR_PAGINA)) : null;
  const irA = async (n: number) => {
    if (n < 0) return;
    if (n >= paginas.length) {
      if (!query.hasNextPage) return;
      await query.fetchNextPage();
    }
    setPagina(n);
    setElegidos(new Set());
    setTodoFiltrado(false);
    tabla.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const [importando, setImportando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [historial, setHistorial] = useState(false);

  // Eliminar, reasignar, importar y exportar contactos es de quien gestiona el equipo. Etiquetar, de cualquiera que no sea observador.
  const puedeEliminar = ["OWNER", "ADMIN", "MANAGER"].includes(account?.role ?? "");
  const puedeEtiquetar = account?.role !== "VIEWER";
  const mutaciones = useContactMutations();
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const idsVisibles = items.map((c) => c.id);
  const elegidosVisibles = idsVisibles.filter((id) => elegidos.has(id));
  const todosElegidos = idsVisibles.length > 0 && elegidosVisibles.length === idsVisibles.length;
  const cambiarFiltros = (f: ContactFilters) => {
    setFiltros(f);
    setPagina(0);
    setElegidos(new Set());
    setTodoFiltrado(false);
  };
  const alternar = (id: string) => {
    setTodoFiltrado(false);
    setElegidos((prev) => {
      const sig = new Set(prev);
      if (sig.has(id)) sig.delete(id);
      else sig.add(id);
      return sig;
    });
  };

  return (
    <PageContainer className="space-y-5">
      <PageHeader
        title="Contactos"
        description="Tu base de datos en un solo lugar, gestiona a tus clientes de la mejor manera."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {puedeEliminar ? (
              <Button variant="secondary" onClick={() => setHistorial(true)}>
                <History /> Historial
              </Button>
            ) : null}
            {account?.role !== "VIEWER" ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus /> Nuevo contacto
              </Button>
            ) : null}
          </div>
        }
      />
      {puedeEliminar ? <ResumenContactos onImportar={() => setImportando(true)} onAutomatica={() => setAutomatica(true)} onExportar={() => setExportando(true)} /> : null}
      <DeshacerCarga activo={puedeEliminar} />
      <PestanasContactos filtros={filtros} onChange={cambiarFiltros} />
      <FiltrosContactos filtros={filtros} onChange={cambiarFiltros} etiquetas={tags ?? []} puedeFiltrarResponsable={puedeEliminar} />

      {puedeEliminar && (elegidosVisibles.length > 0 || todoFiltrado) ? (
        // Mientras se ve la lista anterior (datos viejos) no se puede actuar: el total y los filtros aún no coinciden.
        <div className={cn("space-y-2", query.isPlaceholderData && "pointer-events-none opacity-50")} aria-busy={query.isPlaceholderData}>
          <AccionesMasivas
            destino={todoFiltrado ? { filter: filtros } : { ids: elegidosVisibles }}
            cantidad={todoFiltrado ? (total ?? 0) : elegidosVisibles.length}
            etiquetas={tags ?? []}
            onLimpiar={() => {
              setElegidos(new Set());
              setTodoFiltrado(false);
            }}
            onExportar={() => setExportando(true)}
            onEliminar={todoFiltrado ? undefined : () => setConfirmando(true)}
          />
          {!todoFiltrado && !query.isPlaceholderData && todosElegidos && total && total > idsVisibles.length ? (
            <p className="text-[12.5px] text-muted">
              Elegiste los {idsVisibles.length} que ves.{" "}
              <button type="button" className="font-medium text-brand underline" onClick={() => setTodoFiltrado(true)}>
                Elegir los {new Intl.NumberFormat("es-CO").format(total)} que coinciden{countUserFilters(filtros) || filtros.search ? " con los filtros" : ""}
              </button>
            </p>
          ) : null}
        </div>
      ) : null}

      <div ref={tabla} className="scroll-mt-4 overflow-x-auto rounded-2xl border border-border bg-surface shadow-card">
        {query.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState title={countUserFilters(filtros) || filtros.search ? "Ningún contacto coincide" : "Aún no hay contactos aquí"} description={countUserFilters(filtros) || filtros.search ? "Prueba quitando algún filtro." : "Los contactos se crean solos cuando alguien escribe por un canal conectado. También puedes crearlos a mano."} />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-surface-2/70 text-left text-[12px] text-muted">
              <tr>
                {puedeEliminar ? (
                  <th className="w-10 py-2.5 pl-4">
                    <input
                      type="checkbox"
                      aria-label="Elegir todos los contactos de la lista"
                      className="size-4 cursor-pointer accent-[var(--color-primary,#e11d2e)]"
                      checked={todosElegidos}
                      onChange={() => {
                        setTodoFiltrado(false);
                        setElegidos(todosElegidos ? new Set() : new Set(idsVisibles));
                      }}
                    />
                  </th>
                ) : null}
                <th className="px-2 py-2.5 font-medium sm:px-4">Nombre</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Celular</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Etiquetas</th>
                <th className="px-2 py-2.5 font-medium sm:px-4">Embudo</th>
                <th className="hidden px-3 py-2.5 text-center font-medium sm:table-cell">Origen</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Asignado</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Fecha de ingreso</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Actividad</th>
              </tr>
            </thead>
            <tbody className={cn("anim-5-tabla", query.isPlaceholderData && "anim-5-cambia")}>
              {items.map((c, i) => (
                <tr key={c.id} onClick={() => setFicha(c.id)} style={{ "--i": i } as React.CSSProperties} className="fila-entra cursor-pointer border-t border-border/70 transition hover:bg-surface-2/50">
                  {puedeEliminar ? (
                    <td className="w-10 py-3 pl-4" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Elegir a ${c.name ?? "este contacto"}`}
                        className="size-4 cursor-pointer accent-[var(--color-primary,#e11d2e)]"
                        checked={elegidos.has(c.id)}
                        onChange={() => alternar(c.id)}
                      />
                    </td>
                  ) : null}
                  <td className="max-w-[10.5rem] px-2 py-3 sm:max-w-none sm:px-4">
                    <FichaRapida contacto={c}>
                      <Link
                        href={`/contactos/${c.id}`}
                        onClick={(e) => {
                          // Un clic normal abre el panel; con Ctrl o Cmd (nueva pestaña) sigue el enlace de siempre.
                          if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
                          e.preventDefault();
                          setFicha(c.id);
                        }}
                        className="flex items-center gap-3"
                      >
                        <Avatar name={c.name} size={34} className="hidden sm:inline-flex" />
                        <span>
                          <span className="flex items-center gap-1 font-medium">
                            {c.name ?? "Sin nombre"}
                            {c.followUp ? <Star className="size-3.5 fill-amber-400 text-amber-500" aria-label="En seguimiento" /> : null}
                          </span>
                          {c.city ? <span className="block text-[12px] text-muted">{c.city}</span> : null}
                          <span className="block text-[12px] text-muted tabular md:hidden">{formatPhone(c.identifiers.find((i) => i.type === "PHONE")?.value) || ""}</span>
                        </span>
                      </Link>
                    </FichaRapida>
                  </td>
                  <td className="hidden px-4 py-3 text-muted tabular md:table-cell">{formatPhone(c.identifiers.find((i) => i.type === "PHONE")?.value) || "—"}</td>
                  <td className="hidden px-4 py-3 lg:table-cell">
                    <EtiquetasCelda contacto={c} catalogo={tags ?? []} puedeEditar={puedeEtiquetar} />
                  </td>
                  <td className="px-2 py-3 sm:px-4">
                    <EstadoSelect personId={c.id} status={c.status} puedeEditar={puedeEtiquetar} />
                  </td>
                  <td className="hidden px-3 py-3 text-center sm:table-cell">
                    <OrigenChip source={c.source} />
                  </td>
                  <td className="hidden px-2 py-3 sm:table-cell">
                    <AsignadosCelda personId={c.id} ownerId={c.ownerId} assigneeIds={c.assigneeIds ?? []} puedeAsignar={puedeEliminar} />
                  </td>
                  <td className="hidden px-4 py-3 whitespace-nowrap lg:table-cell">
                    <span className="block">{new Date(c.createdAt).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}</span>
                    <span className="block text-[12px] text-muted">{new Date(c.createdAt).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })}</span>
                  </td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{timeAgo(c.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {/* El margen extra (abajo en el celular, a la derecha en el computador) deja libre el botón de ayuda, que flota en esa esquina. */}
        {items.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 max-md:pb-16 md:pr-20 text-[12.5px] text-muted">
            <span>
              Mostrando {paginaActual * POR_PAGINA + 1} - {paginaActual * POR_PAGINA + items.length}
              {total != null ? ` de ${new Intl.NumberFormat("es-CO").format(total)}` : ""}
            </span>
            {paginaActual > 0 || hayMas ? (
              <nav className="flex items-center gap-2" aria-label="Páginas de contactos">
                <Button size="sm" variant="secondary" onClick={() => irA(paginaActual - 1)} disabled={paginaActual === 0 || query.isFetchingNextPage} aria-label="Página anterior">
                  <ChevronLeft /> Anterior
                </Button>
                <span className="px-1 tabular-nums" aria-current="page">
                  Página {paginaActual + 1}
                  {totalPaginas != null ? ` de ${totalPaginas}` : ""}
                </span>
                <Button size="sm" variant="secondary" onClick={() => irA(paginaActual + 1)} disabled={!hayMas} loading={query.isFetchingNextPage} aria-label="Página siguiente">
                  Siguiente <ChevronRight />
                </Button>
              </nav>
            ) : null}
          </div>
        ) : null}
      </div>

      <Sheet open={!!ficha} onOpenChange={(v) => !v && setFicha(null)} title="Hoja de vida del contacto">
        {ficha ? <ContactProfilePage personId={ficha} variant="panel" /> : null}
      </Sheet>
      <NuevoContactoDialog open={creating} onOpenChange={setCreating} />
      {puedeEliminar ? (
        <>
          <ImportarDialog open={importando} onOpenChange={setImportando} />
          <FuentesDialog open={automatica} onOpenChange={setAutomatica} />
          <HistorialDialog open={historial} onOpenChange={setHistorial} />
          <ExportarDialog open={exportando} onOpenChange={setExportando} elegidos={todoFiltrado ? [] : elegidosVisibles} filtros={filtros} total={total} />
        </>
      ) : null}
      <Dialog
        open={confirmando}
        onOpenChange={setConfirmando}
        title={elegidosVisibles.length === 1 ? "¿Eliminar este contacto?" : `¿Eliminar ${elegidosVisibles.length} contactos?`}
        description="Se eliminan de verdad, con sus chats, mensajes, oportunidades, tareas, etiquetas y notas, para todo el equipo. No se puede deshacer. Si solo quieres limpiar el chat y conservar el contacto, usa «Vaciar chat» en la bandeja."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={mutaciones.removeMany.isPending}
              onClick={() =>
                mutaciones.removeMany.mutate(elegidosVisibles, {
                  onSuccess: () => {
                    setConfirmando(false);
                    setElegidos(new Set());
                  },
                })
              }
            >
              Eliminar {elegidosVisibles.length === 1 ? "contacto" : "contactos"}
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}
