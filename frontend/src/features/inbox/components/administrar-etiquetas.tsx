"use client";

import { useState } from "react";
import { ArrowLeft, Check, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { useContacts, useTags } from "@/features/contacts/hooks/use-contacts";
import { formatPhone } from "@/lib/format";
import { useSettingsMutations } from "@/features/settings/hooks/use-settings";
import type { Tag } from "@/features/settings/api/settings.service";
import { cn } from "@/lib/utils";
import { COLORES, SelectorDeColor } from "./selector-de-color";

/** Una etiqueta del catálogo: se ve normal, se edita (nombre y color) o pide confirmar antes de borrarse. */
function Fila({ tag, puedeEditar, onContactos }: { tag: Tag; puedeEditar: boolean; onContactos: () => void }) {
  const { updateTag, deleteTag } = useSettingsMutations();
  const [modo, setModo] = useState<"ver" | "editar" | "borrar">("ver");
  const [nombre, setNombre] = useState(tag.name);
  const [color, setColor] = useState(tag.color);

  const empezarAEditar = () => {
    setNombre(tag.name);
    setColor(tag.color);
    setModo("editar");
  };
  const guardar = () => {
    const limpio = nombre.trim();
    if (!limpio) return;
    updateTag.mutate({ id: tag.id, name: limpio, color }, { onSuccess: () => setModo("ver") });
  };

  if (modo === "editar") {
    return (
      <li className="space-y-3 rounded-xl border-2 border-brand bg-brand-soft/40 p-3">
        <label className="block text-xs font-medium text-muted">
          Nombre
          <Input aria-label="Nombre de la etiqueta" value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && guardar()} maxLength={40} className="mt-1" autoFocus />
        </label>
        <SelectorDeColor color={color} onChange={setColor} />
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-2 text-xs text-muted">
            <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: color }} />
            <span className="truncate">{nombre.trim() || "Sin nombre"}</span>
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setModo("ver")} disabled={updateTag.isPending}>
              Cancelar
            </Button>
            <Button variant="primary" size="sm" onClick={guardar} disabled={!nombre.trim() || updateTag.isPending} loading={updateTag.isPending}>
              Guardar
            </Button>
          </div>
        </div>
      </li>
    );
  }

  if (modo === "borrar") {
    return (
      <li className="space-y-2 rounded-xl border-2 border-danger/50 bg-danger/10 p-3">
        <p className="text-sm">
          ¿Borrar la etiqueta <strong>{tag.name}</strong>? Se quitará de <strong>todos los contactos</strong> que la tengan y no se puede deshacer.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setModo("ver")} disabled={deleteTag.isPending}>
            Cancelar
          </Button>
          <Button variant="danger" size="sm" onClick={() => deleteTag.mutate(tag.id)} disabled={deleteTag.isPending} loading={deleteTag.isPending}>
            Sí, borrar
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
      <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ background: tag.color }} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{tag.name}</span>
      <Button variant="secondary" size="sm" aria-label={`Poner o quitar ${tag.name} a contactos`} title="Elegir a qué contactos se les pone esta etiqueta" onClick={onContactos}>
        <Users /> Contactos
      </Button>
      {puedeEditar ? (
        <>
          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${tag.name}`} title="Cambiar nombre o color" onClick={empezarAEditar}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Borrar ${tag.name}`} title="Borrar etiqueta" onClick={() => setModo("borrar")} className={cn("text-danger hover:text-danger")}>
            <Trash2 />
          </Button>
        </>
      ) : null}
    </li>
  );
}

/** Los contactos de una etiqueta: se busca a la persona y se marca o desmarca; el cambio se guarda al instante. */
function ContactosDeLaEtiqueta({ tag, onVolver }: { tag: Tag; onVolver: () => void }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const [busqueda, setBusqueda] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useContacts({ search: busqueda.trim() || undefined });
  const contactos = data?.pages.flatMap((pagina) => pagina.items) ?? [];

  async function alternar(id: string, puesta: boolean) {
    setOcupado(id);
    try {
      if (puesta) await contactsService.untag(id, tag.id);
      else await contactsService.tag(id, tag.id);
      await Promise.all([qc.invalidateQueries({ queryKey: ["contacts", acc] }), qc.invalidateQueries({ queryKey: ["inbox", acc] })]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar el cambio");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-sm" aria-label="Volver a las etiquetas" onClick={onVolver}>
          <ArrowLeft />
        </Button>
        <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ background: tag.color }} />
        <h3 className="min-w-0 flex-1 truncate text-[15px] font-bold">Contactos con «{tag.name}»</h3>
      </div>
      <Input aria-label="Buscar contacto" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, teléfono o correo" />
      {isPending ? (
        <p className="text-sm text-muted">Cargando…</p>
      ) : isError ? (
        <p className="text-sm text-danger">No se pudieron cargar los contactos.</p>
      ) : contactos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No hay contactos que coincidan.</p>
      ) : (
        <ul aria-label="Contactos" className="-mx-1 max-h-[50vh] space-y-0.5 overflow-y-auto px-1">
          {contactos.map((c) => {
            const puesta = c.tags.some((t) => t.tag.id === tag.id);
            const dato = c.identifiers[0];
            const nombre = c.name?.trim() || (dato ? (dato.type === "PHONE" ? formatPhone(dato.value) : dato.value) : "Sin nombre");
            return (
              <li key={c.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={puesta}
                  aria-label={nombre}
                  disabled={ocupado === c.id}
                  onClick={() => alternar(c.id, puesta)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{nombre}</span>
                    {dato && c.name?.trim() ? <span className="block truncate text-xs text-muted">{dato.type === "PHONE" ? formatPhone(dato.value) : dato.value}</span> : null}
                  </span>
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition", puesta ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2")}>{puesta ? <Check className="size-4" strokeWidth={3} /> : null}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {hasNextPage ? (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
          Ver más contactos
        </Button>
      ) : null}
    </div>
  );
}

/** Crear una etiqueta nueva (solo dueño, administrador y gerente): el catálogo es cerrado y lo usa también el agente de IA. */
function NuevaEtiqueta() {
  const { createTag } = useSettingsMutations();
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState(COLORES[5]!);
  const crear = () => {
    const limpio = nombre.trim();
    if (!limpio) return;
    createTag.mutate({ name: limpio, color }, { onSuccess: () => setNombre("") });
  };
  return (
    <div className="mt-4 space-y-2 border-t border-border pt-4">
      <p className="text-xs font-medium text-muted">Nueva etiqueta</p>
      <div className="flex gap-2">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && crear()} placeholder="Ej.: 💰 Por pagar" maxLength={40} aria-label="Nombre de la nueva etiqueta" />
        <Button variant="primary" onClick={crear} disabled={!nombre.trim() || createTag.isPending} aria-label="Crear etiqueta">
          <Plus />
        </Button>
      </div>
      <SelectorDeColor color={color} onChange={setColor} />
    </div>
  );
}

/**
 * Administrar las etiquetas: es el único lugar donde se ponen y se quitan. Cada etiqueta tiene su botón «Contactos» para
 * elegir a quién se le pone; quien es dueño, administrador o gerente además crea etiquetas y cambia su nombre y color o
 * las borra. Cada contacto apunta a la etiqueta por su identidad, así que cualquier cambio queda aplicado a todos a la vez.
 */
export function AdministrarEtiquetas({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: catalogo } = useTags();
  const rol = useActiveAccount()?.role;
  const puedeEditar = !!rol && ["OWNER", "ADMIN", "MANAGER"].includes(rol);
  const [elegida, setElegida] = useState<string | null>(null);
  const tag = catalogo?.find((t) => t.id === elegida);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setElegida(null);
        onOpenChange(v);
      }}
      title="Administrar etiquetas"
      description={tag ? "Marca a los contactos que llevan esta etiqueta." : "Aquí se ponen y se quitan las etiquetas. Lo que cambies se aplica a todos los contactos."}
      className="max-w-md"
    >
      {tag ? (
        <ContactosDeLaEtiqueta tag={tag} onVolver={() => setElegida(null)} />
      ) : (
        <>
          {catalogo?.length ? (
            <ul className="-mx-1 max-h-[60vh] space-y-2 overflow-y-auto px-1 py-0.5" aria-label="Etiquetas">
              {catalogo.map((t) => (
                <Fila key={t.id} tag={t} puedeEditar={puedeEditar} onContactos={() => setElegida(t.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Todavía no hay etiquetas{puedeEditar ? ". Crea la primera aquí abajo." : ". Pídele a un administrador que cree algunas."}</p>
          )}
          {puedeEditar ? <NuevaEtiqueta /> : null}
        </>
      )}
    </Dialog>
  );
}
