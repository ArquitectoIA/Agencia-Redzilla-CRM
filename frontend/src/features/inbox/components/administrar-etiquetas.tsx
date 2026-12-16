"use client";

import { useState } from "react";
import { ArrowLeft, Check, Pencil, Plus, RotateCcw, Sparkles, Trash2, Users } from "lucide-react";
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
import { esDeFabrica, type Tag } from "@/features/settings/api/settings.service";
import type { ContactListItem } from "@/features/contacts/types";
import { cn } from "@/lib/utils";
import { NuevaEtiqueta } from "./nueva-etiqueta";
import { SelectorDeColor } from "./selector-de-color";
import { datoDelContacto, nombreDelContacto } from "./selector-de-contactos";

/** Una etiqueta del catálogo: se ve normal, se edita (nombre y color) o pide confirmar antes de borrarse. */
function Fila({ tag, chats, onVerChats }: { tag: Tag; chats: number | undefined; onVerChats: () => void }) {
  const { updateTag, deleteTag, restoreTag } = useSettingsMutations();
  const delSistema = !!tag.systemKey;
  const defabrica = esDeFabrica(tag);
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
      {delSistema ? <Sparkles aria-hidden className="size-4 shrink-0" style={{ color: tag.color }} /> : <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ background: tag.color }} />}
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
      {defabrica ? (
        <Button variant="ghost" size="icon-sm" aria-label={`Restaurar el nombre de ${tag.name}`} title="Devolverle su nombre original" onClick={() => restoreTag.mutate(tag.id)} disabled={restoreTag.isPending}>
          <RotateCcw />
        </Button>
      ) : (
        <Button variant="ghost" size="icon-sm" aria-label={`Borrar ${tag.name}`} title="Borrar etiqueta" onClick={() => setModo("borrar")} className={cn("text-danger hover:text-danger")}>
          <Trash2 />
        </Button>
      )}
    </li>
  );
}

/** Un contacto de la etiqueta: se elige con su casilla y, a la derecha, se ven los puntos de color de las etiquetas que ya tiene. */
function FilaDeContacto({ contacto, elegido, onAlternar }: { contacto: ContactListItem; elegido: boolean; onAlternar: () => void }) {
  const dato = datoDelContacto(contacto);
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={elegido}
        aria-label={nombreDelContacto(contacto)}
        onClick={onAlternar}
        className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition", elegido ? "border-brand bg-brand-soft/50" : "border-border hover:bg-surface-2")}
      >
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition", elegido ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2")}>{elegido ? <Check className="size-4" strokeWidth={3} /> : null}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{nombreDelContacto(contacto)}</span>
          {dato && contacto.name?.trim() ? <span className="block truncate text-xs text-muted">{dato}</span> : null}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {contacto.tags.slice(0, 5).map((t) => (
            <span key={t.tag.id} aria-hidden title={t.tag.name} className="size-2.5 rounded-full" style={{ background: t.tag.color }} />
          ))}
        </span>
      </button>
    </li>
  );
}

/**
 * Los chats de una etiqueta, como «Listas» de WhatsApp: cuántos son y cuáles. Se pueden elegir varios (o todos los que se
 * ven) y, con una sola pulsación por etiqueta, añadirles o quitarles esa etiqueta a todos los elegidos a la vez.
 */
function ChatsDeLaEtiqueta({ tag, catalogo, onVolver }: { tag: Tag; catalogo: Tag[]; onVolver: () => void }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const [busqueda, setBusqueda] = useState("");
  const [elegidos, setElegidos] = useState<ReadonlySet<string>>(new Set());
  const [ocupada, setOcupada] = useState<string | null>(null);
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useContacts({ tagIds: [tag.id], search: busqueda.trim() || undefined });
  const contactos = data?.pages.flatMap((p) => p.items) ?? [];
  const seleccion = contactos.filter((c) => elegidos.has(c.id));
  const todos = contactos.length > 0 && seleccion.length === contactos.length;

  const alternar = (id: string) =>
    setElegidos((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });

  async function aplicar(t: Tag, accion: "poner" | "quitar") {
    const objetivo = seleccion.filter((c) => c.tags.some((x) => x.tag.id === t.id) === (accion === "quitar"));
    if (objetivo.length === 0) return;
    setOcupada(t.id);
    const resultados = await Promise.allSettled(objetivo.map((c) => (accion === "poner" ? contactsService.tag(c.id, t.id) : contactsService.untag(c.id, t.id))));
    const fallaron = resultados.filter((r) => r.status === "rejected").length;
    await Promise.all([qc.invalidateQueries({ queryKey: ["contacts", acc] }), qc.invalidateQueries({ queryKey: ["inbox", acc] })]);
    setOcupada(null);
    const hechos = objetivo.length - fallaron;
    if (fallaron > 0) toast.error(`No se pudo cambiar a ${fallaron} ${fallaron === 1 ? "contacto" : "contactos"}`);
    else toast.success(`${accion === "poner" ? "Etiqueta «" + t.name + "» puesta a" : "Etiqueta «" + t.name + "» quitada a"} ${hechos} ${hechos === 1 ? "contacto" : "contactos"}`);
    // A quienes ya no tienen esta etiqueta se les va de la lista: se limpia la selección para no dejar elegidos fantasma.
    setElegidos(new Set());
  }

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
      {isPending ? (
        <p className="text-sm text-muted">Cargando…</p>
      ) : isError ? (
        <p className="text-sm text-danger">No se pudieron cargar los chats.</p>
      ) : contactos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{busqueda.trim() ? "No hay contactos que coincidan." : "Ningún chat tiene esta etiqueta todavía."}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              role="checkbox"
              aria-checked={todos}
              onClick={() => setElegidos(todos ? new Set() : new Set(contactos.map((c) => c.id)))}
              className="inline-flex shrink-0 items-center gap-2 text-[13px] font-semibold whitespace-nowrap"
            >
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 transition", todos ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2")}>{todos ? <Check className="size-3.5" strokeWidth={3} /> : null}</span>
              Elegir todos ({contactos.length})
            </button>
            <span className="min-w-0 text-right text-xs text-muted">{seleccion.length > 0 ? `${seleccion.length} ${seleccion.length === 1 ? "elegido" : "elegidos"}` : "Elige uno o varios para cambiarles las etiquetas"}</span>
          </div>
          <ul aria-label="Chats con esta etiqueta" className="-mx-1 max-h-[34vh] space-y-1.5 overflow-y-auto px-1 py-0.5">
            {contactos.map((c) => (
              <FilaDeContacto key={c.id} contacto={c} elegido={elegidos.has(c.id)} onAlternar={() => alternar(c.id)} />
            ))}
          </ul>
        </>
      )}
      {hasNextPage ? (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
          Ver más
        </Button>
      ) : null}
      {seleccion.length > 0 ? (
        <div role="group" aria-label="Cambiar etiquetas de los elegidos" className="space-y-1 rounded-xl border-2 border-brand/40 bg-surface-2/60 p-2">
          <p className="px-1 text-xs font-semibold">Etiquetas para {seleccion.length} {seleccion.length === 1 ? "elegido" : "elegidos"}</p>
          <ul className="max-h-40 space-y-0.5 overflow-y-auto">
            {catalogo.map((t) => {
              const tienen = seleccion.filter((c) => c.tags.some((x) => x.tag.id === t.id)).length;
              return (
                <li key={t.id} className="flex items-center gap-2 rounded-lg px-1.5 py-1">
                  <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: t.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{t.name}</span>
                    <span className="block text-[11px] text-muted">{tienen === seleccion.length ? "La tienen todos" : tienen === 0 ? "No la tiene ninguno" : `La tienen ${tienen} de ${seleccion.length}`}</span>
                  </span>
                  <Button size="sm" variant="secondary" disabled={ocupada !== null || tienen === seleccion.length} onClick={() => aplicar(t, "poner")} aria-label={`Añadir ${t.name}`}>
                    Añadir
                  </Button>
                  <Button size="sm" variant="ghost" disabled={ocupada !== null || tienen === 0} onClick={() => aplicar(t, "quitar")} aria-label={`Quitar ${t.name}`}>
                    Quitar
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Administrar el catálogo de etiquetas: cambiar nombre y color, borrarlas, y ver cuántos y cuáles chats tiene cada una (y elegir
 * varios para quitarles o ponerles etiquetas a la vez). Crear una nueva se hace con «Nueva etiqueta». Cada contacto
 * apunta a la etiqueta por su identidad, así que cualquier cambio queda aplicado a todos a la vez. Solo dueño, administrador y gerente.
 */
export function AdministrarEtiquetas({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: catalogo } = useTags();
  const { data: conteo } = useConteoPorEtiqueta();
  const [elegida, setElegida] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [creandoDelSistema, setCreandoDelSistema] = useState(false);
  const tag = catalogo?.find((t) => t.id === elegida);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setElegida(null);
        onOpenChange(v);
      }}
      title="Administrar etiquetas"
      description={tag ? "Los chats que tienen esta etiqueta. Elige varios para cambiarles las etiquetas a la vez." : "Edita o borra etiquetas y mira qué chats tiene cada una. Lo que cambies se aplica a todos los contactos."}
      className="max-w-md"
    >
      {tag && catalogo ? (
        <ChatsDeLaEtiqueta tag={tag} catalogo={catalogo} onVolver={() => setElegida(null)} />
      ) : (
        <>
          {catalogo?.length ? (
            <div className="-mx-1 max-h-[60vh] space-y-4 overflow-y-auto px-1 py-0.5">
              {catalogo.some((t) => !t.systemKey) ? (
                <ul className="space-y-2" aria-label="Etiquetas">
                  {catalogo.filter((t) => !t.systemKey).map((t) => (
                    <Fila key={t.id} tag={t} chats={conteo?.[t.id]} onVerChats={() => setElegida(t.id)} />
                  ))}
                </ul>
              ) : null}
              {catalogo.some((t) => !!t.systemKey) ? (
                <section aria-label="Etiquetas del sistema" className="space-y-2">
                  <p className="text-xs text-muted">
                    <strong className="text-foreground">Del sistema.</strong> Las pone Redzy automáticamente. Puedes cambiarles el nombre y el color. Las cinco de fábrica se pueden devolver a su nombre original y no se borran; las que crees tú, sí.
                  </p>
                  <ul className="space-y-2" aria-label="Del sistema">
                    {catalogo.filter((t) => !!t.systemKey).map((t) => (
                      <Fila key={t.id} tag={t} chats={conteo?.[t.id]} onVerChats={() => setElegida(t.id)} />
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted">Todavía no hay etiquetas. Crea la primera con «Nueva etiqueta».</p>
          )}
          <div className="mt-4 border-t border-border pt-4">
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" size="sm" className="w-full border border-border-input" onClick={() => setCreando(true)}>
                <Plus /> Nueva etiqueta
              </Button>
              <Button variant="ghost" size="sm" className="w-full border border-border-input" onClick={() => setCreandoDelSistema(true)}>
                <Sparkles /> Nueva del sistema
              </Button>
            </div>
          </div>
        </>
      )}
      <NuevaEtiqueta open={creando} onOpenChange={setCreando} />
      <NuevaEtiqueta open={creandoDelSistema} onOpenChange={setCreandoDelSistema} delSistema />
    </Dialog>
  );
}
