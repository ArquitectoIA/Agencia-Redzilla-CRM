"use client";

import { useState } from "react";
import { ArrowLeft, Check, ChevronDown, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { useContacts, useTags } from "@/features/contacts/hooks/use-contacts";
import { useConteoPorEtiqueta } from "../hooks/use-inbox";
import { useSettingsMutations } from "@/features/settings/hooks/use-settings";
import type { Tag } from "@/features/settings/api/settings.service";
import type { ContactListItem } from "@/features/contacts/types";
import { cn } from "@/lib/utils";
import { NuevaEtiqueta } from "./nueva-etiqueta";
import { SelectorDeColor } from "./selector-de-color";
import { datoDelContacto, nombreDelContacto } from "./selector-de-contactos";

/** Una etiqueta del catálogo: se ve normal, se edita (nombre y color) o pide confirmar antes de borrarse. */
function Fila({ tag, chats, onVerChats }: { tag: Tag; chats: number | undefined; onVerChats: () => void }) {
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
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{tag.name}</span>
        <span className="block text-xs text-muted">{chats ? `${chats} ${chats === 1 ? "chat" : "chats"}` : "Sin chats"}</span>
      </span>
      <Button variant="secondary" size="sm" aria-label={`Ver los chats con ${tag.name}`} title="Ver qué chats tienen esta etiqueta" onClick={onVerChats}>
        <Users /> Chats
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Editar ${tag.name}`} title="Cambiar nombre o color" onClick={empezarAEditar}>
        <Pencil />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Borrar ${tag.name}`} title="Borrar etiqueta" onClick={() => setModo("borrar")} className={cn("text-danger hover:text-danger")}>
        <Trash2 />
      </Button>
    </li>
  );
}

/** Un contacto de la etiqueta: al tocarlo se abre su mini menú con las etiquetas que tiene (para quitarlas) y las demás (para añadirlas). */
function FilaDeContacto({ contacto, catalogo }: { contacto: ContactListItem; catalogo: Tag[] }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const [abierto, setAbierto] = useState(false);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const puestas = new Set(contacto.tags.map((t) => t.tag.id));
  const dato = datoDelContacto(contacto);

  async function alternar(id: string) {
    setOcupada(id);
    try {
      if (puestas.has(id)) await contactsService.untag(contacto.id, id);
      else await contactsService.tag(contacto.id, id);
      await Promise.all([qc.invalidateQueries({ queryKey: ["contacts", acc] }), qc.invalidateQueries({ queryKey: ["inbox", acc] })]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar el cambio");
    } finally {
      setOcupada(null);
    }
  }

  return (
    <li className="rounded-xl border border-border">
      <button type="button" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} aria-label={`Etiquetas de ${nombreDelContacto(contacto)}`} className="flex w-full items-center gap-3 px-3 py-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{nombreDelContacto(contacto)}</span>
          {dato && contacto.name?.trim() ? <span className="block truncate text-xs text-muted">{dato}</span> : null}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {contacto.tags.slice(0, 4).map((t) => (
            <span key={t.tag.id} aria-hidden title={t.tag.name} className="size-2.5 rounded-full" style={{ background: t.tag.color }} />
          ))}
          <ChevronDown className={cn("ml-1 size-4 text-muted transition", abierto && "rotate-180")} />
        </span>
      </button>
      {abierto ? (
        <div role="group" aria-label={`Etiquetas de ${nombreDelContacto(contacto)}`} className="space-y-0.5 border-t border-border bg-surface-2/50 px-2 py-1.5">
          {catalogo.map((t) => {
            const puesta = puestas.has(t.id);
            return (
              <button key={t.id} type="button" role="checkbox" aria-checked={puesta} disabled={ocupada === t.id} onClick={() => alternar(t.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                <span className="size-3 shrink-0 rounded-full" style={{ background: t.color }} />
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 transition", puesta ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface")}>{puesta ? <Check className="size-3.5" strokeWidth={3} /> : null}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </li>
  );
}

/** Los chats de una etiqueta, como «Listas» de WhatsApp: cuántos son, cuáles, y desde cada uno se cambian sus etiquetas. */
function ChatsDeLaEtiqueta({ tag, catalogo, onVolver }: { tag: Tag; catalogo: Tag[]; onVolver: () => void }) {
  const [busqueda, setBusqueda] = useState("");
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useContacts({ tagId: tag.id, search: busqueda.trim() || undefined });
  const contactos = data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-sm" aria-label="Volver a las etiquetas" onClick={onVolver}>
          <ArrowLeft />
        </Button>
        <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ background: tag.color }} />
        <h3 className="min-w-0 flex-1 truncate text-[15px] font-bold">{tag.name}</h3>
        {!isPending && !isError ? <span className="shrink-0 text-xs text-muted">{contactos.length}{hasNextPage ? "+" : ""} {contactos.length === 1 && !hasNextPage ? "chat" : "chats"}</span> : null}
      </div>
      <Input aria-label="Buscar en esta etiqueta" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, teléfono o correo" />
      <p className="text-xs text-muted">Toca un contacto para quitarle etiquetas o ponerle otras.</p>
      {isPending ? (
        <p className="text-sm text-muted">Cargando…</p>
      ) : isError ? (
        <p className="text-sm text-danger">No se pudieron cargar los chats.</p>
      ) : contactos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{busqueda.trim() ? "No hay contactos que coincidan." : "Ningún chat tiene esta etiqueta todavía."}</p>
      ) : (
        <ul aria-label="Chats con esta etiqueta" className="-mx-1 max-h-[50vh] space-y-1.5 overflow-y-auto px-1 py-0.5">
          {contactos.map((c) => (
            <FilaDeContacto key={c.id} contacto={c} catalogo={catalogo} />
          ))}
        </ul>
      )}
      {hasNextPage ? (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
          Ver más
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Administrar el catálogo de etiquetas: cambiar nombre y color, borrarlas, y ver cuántos y cuáles chats tiene cada una (con un
 * mini menú por contacto para quitarle o ponerle etiquetas). Crear una nueva se hace con «Nueva etiqueta». Cada contacto
 * apunta a la etiqueta por su identidad, así que cualquier cambio queda aplicado a todos a la vez. Solo dueño, administrador y gerente.
 */
export function AdministrarEtiquetas({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: catalogo } = useTags();
  const { data: conteo } = useConteoPorEtiqueta();
  const [elegida, setElegida] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const tag = catalogo?.find((t) => t.id === elegida);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setElegida(null);
        onOpenChange(v);
      }}
      title="Administrar etiquetas"
      description={tag ? "Los chats que tienen esta etiqueta." : "Edita o borra etiquetas y mira qué chats tiene cada una. Lo que cambies se aplica a todos los contactos."}
      className="max-w-md"
    >
      {tag && catalogo ? (
        <ChatsDeLaEtiqueta tag={tag} catalogo={catalogo} onVolver={() => setElegida(null)} />
      ) : (
        <>
          {catalogo?.length ? (
            <ul className="-mx-1 max-h-[60vh] space-y-2 overflow-y-auto px-1 py-0.5" aria-label="Etiquetas">
              {catalogo.map((t) => (
                <Fila key={t.id} tag={t} chats={conteo?.[t.id]} onVerChats={() => setElegida(t.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Todavía no hay etiquetas. Crea la primera con «Nueva etiqueta».</p>
          )}
          <div className="mt-4 border-t border-border pt-4">
            <Button variant="ghost" size="sm" className="w-full border border-border-input" onClick={() => setCreando(true)}>
              <Plus /> Nueva etiqueta
            </Button>
          </div>
        </>
      )}
      <NuevaEtiqueta open={creando} onOpenChange={setCreando} />
    </Dialog>
  );
}
