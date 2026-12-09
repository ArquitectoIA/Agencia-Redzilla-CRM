"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Input, Select, Skeleton } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatPhone, timeAgo } from "@/lib/format";
import { useContactMutations, useContacts, useTags } from "../hooks/use-contacts";
import { EtiquetasCelda } from "./etiquetas-celda";
import { ExportarDialog } from "./exportar-dialog";
import { ImportarDialog } from "./importar-dialog";
import { NuevoContactoDialog } from "./nuevo-contacto-dialog";
import { ResponsableSelect } from "./responsable-select";

export function ContactsPage() {
  const account = useActiveAccount();
  const params = useSearchParams();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tagId, setTagId] = useState("");
  const [creating, setCreating] = useState(() => params.get("nuevo") === "1");
  const query = useContacts({ search: search || undefined, tagId: tagId || undefined });
  const { data: tags } = useTags();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const [importando, setImportando] = useState(false);
  const [exportando, setExportando] = useState(false);

  // Eliminar, reasignar, importar y exportar contactos es de quien gestiona el equipo. Etiquetar, de cualquiera que no sea observador.
  const puedeEliminar = ["OWNER", "ADMIN", "MANAGER"].includes(account?.role ?? "");
  const puedeEtiquetar = account?.role !== "VIEWER";
  const mutaciones = useContactMutations();
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const idsVisibles = items.map((c) => c.id);
  const elegidosVisibles = idsVisibles.filter((id) => elegidos.has(id));
  const todosElegidos = idsVisibles.length > 0 && elegidosVisibles.length === idsVisibles.length;
  const alternar = (id: string) =>
    setElegidos((prev) => {
      const sig = new Set(prev);
      if (sig.has(id)) sig.delete(id);
      else sig.add(id);
      return sig;
    });

  return (
    <PageContainer className="space-y-5">
      <PageHeader
        title="Contactos"
        description="Cada persona con un solo person_id, aunque escriba por varios canales o números."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {puedeEliminar ? (
              <>
                <Button variant="secondary" onClick={() => setImportando(true)}>
                  <Upload /> Importar
                </Button>
                <Button variant="secondary" onClick={() => setExportando(true)}>
                  <Download /> Exportar
                </Button>
              </>
            ) : null}
            {account?.role !== "VIEWER" ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus /> Nuevo contacto
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="flex flex-wrap gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre o teléfono (300 123 4567)" className="pl-9" />
        </div>
        <Select value={tagId} onChange={(e) => setTagId(e.target.value)} className="w-56">
          <option value="">Todas las etiquetas</option>
          {tags?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>

      {puedeEliminar && elegidosVisibles.length > 0 ? (
        <div role="toolbar" aria-label="Acciones sobre los contactos elegidos" className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-[13px] shadow-card">
          <span aria-live="polite" className="font-semibold">
            {elegidosVisibles.length === 1 ? "1 elegido" : `${elegidosVisibles.length} elegidos`}
          </span>
          <Button size="sm" variant="danger" onClick={() => setConfirmando(true)}>
            <Trash2 /> Eliminar
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setElegidos(new Set())} aria-label="Quitar la selección" className="ml-auto">
            <X />
          </Button>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        {query.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState title="Aún no hay contactos aquí" description="Los contactos se crean solos cuando alguien escribe por un canal conectado. También puedes crearlos a mano." />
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
                      onChange={() => setElegidos(todosElegidos ? new Set() : new Set(idsVisibles))}
                    />
                  </th>
                ) : null}
                <th className="px-4 py-2.5 font-medium">Nombre</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Teléfono</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Etiquetas</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Responsable</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Actividad</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} onClick={() => router.push(`/contactos/${c.id}`)} className="cursor-pointer border-t border-border/70 transition hover:bg-surface-2/50">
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
                  <td className="px-4 py-3">
                    <Link href={`/contactos/${c.id}`} className="flex items-center gap-3">
                      <Avatar name={c.name} size={34} />
                      <span>
                        <span className="block font-medium">{c.name ?? "Sin nombre"}</span>
                        {c.city ? <span className="block text-[12px] text-muted">{c.city}</span> : null}
                      </span>
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3 text-muted tabular md:table-cell">{formatPhone(c.identifiers.find((i) => i.type === "PHONE")?.value) || "—"}</td>
                  <td className="hidden px-4 py-3 lg:table-cell">
                    <EtiquetasCelda contacto={c} catalogo={tags ?? []} puedeEditar={puedeEtiquetar} />
                  </td>
                  <td className="hidden px-2 py-3 md:table-cell">
                    <ResponsableSelect personId={c.id} ownerId={c.ownerId} puedeAsignar={puedeEliminar} />
                  </td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{timeAgo(c.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {query.hasNextPage ? (
          <div className="border-t border-border p-3 text-center">
            <Button size="sm" variant="ghost" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>
              Cargar más
            </Button>
          </div>
        ) : null}
      </div>

      <NuevoContactoDialog open={creating} onOpenChange={setCreating} />
      {puedeEliminar ? (
        <>
          <ImportarDialog open={importando} onOpenChange={setImportando} />
          <ExportarDialog open={exportando} onOpenChange={setExportando} elegidos={elegidosVisibles} filtros={{ search: search || undefined, tagId: tagId || undefined }} />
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
