"use client";

import { useState, type ReactNode } from "react";
import { ContextMenu } from "radix-ui";
import { MoreVertical, Pencil, Plus, Trash2, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { Field, Input, Select } from "@/components/ui/primitives";
import { CHANNEL_META, ChannelIcon } from "@/features/inbox/components/channel-icon";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { usePipelineMutations } from "../hooks/use-pipeline";
import type { Pipeline } from "../types";

const claseItemContexto =
  "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-[highlighted]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-muted";

/** Lo que identifica a la línea: el número de WhatsApp con formato, o la cuenta/nombre del canal. */
function etiquetaDeLinea(c: NonNullable<Pipeline["channel"]>): string {
  const dato = c.displayIdentifier ?? c.name;
  return c.type === "WHATSAPP" && /^\+?[\d\s()-]{7,}$/.test(dato) ? formatPhone(dato.replace(/\D/g, "")) : dato;
}

interface AccionesDePestana {
  onRenombrar: (p: Pipeline) => void;
  onBorrar: (p: Pipeline) => void;
}

/** Una pestaña: se pulsa para elegirla, con clic derecho ofrece cambiar el nombre o eliminarla */
function Pestana({ p, activa, puedeAdministrar, onElegir, acciones }: { p: Pipeline; activa: boolean; puedeAdministrar: boolean; onElegir: () => void; acciones: AccionesDePestana }) {
  const pestana = (
    <div
      role="tab"
      aria-selected={activa}
      tabIndex={0}
      data-pestana={p.name}
      onClick={onElegir}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onElegir())}
      className={cn(
        "group relative -mb-px flex max-w-[260px] min-w-[150px] cursor-pointer items-center gap-2 rounded-t-xl border border-b-0 px-4 py-2 text-[13.5px] transition-colors select-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand",
        activa ? "z-10 border-border bg-surface font-bold text-foreground shadow-[0_-2px_6px_rgb(0_0_0/0.04)]" : "border-transparent font-medium text-muted hover:bg-foreground/[0.06] hover:text-foreground",
      )}
    >
      {activa ? <span aria-hidden className="absolute inset-x-3 top-0 h-[3px] rounded-b-full bg-brand" /> : null}
      {/* A qué línea pertenece: el icono de la red y, debajo del nombre, el número (WhatsApp) o la cuenta (Instagram, etc.). */}
      {p.channel ? <ChannelIcon type={p.channel.type} className="size-[18px] shrink-0" /> : <Unlink aria-hidden className="size-4 shrink-0 text-muted/70" />}
      <span className="min-w-0 flex-1" title={p.channel ? `${p.name} · ${CHANNEL_META[p.channel.type].label} ${etiquetaDeLinea(p.channel)}` : `${p.name} · sin línea`}>
        <span className="block truncate leading-tight">{p.name}</span>
        <span data-linea className={cn("block truncate text-[11.5px] leading-tight font-medium", activa ? "text-muted" : "text-muted/80")}>{p.channel ? etiquetaDeLinea(p.channel) : "Sin línea"}</span>
      </span>
      {activa && puedeAdministrar ? (
        <DropdownMenu>
          <DropdownTrigger asChild>
            <button
              type="button"
              aria-label="Opciones del embudo"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className="-mr-2 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
            >
              <MoreVertical className="size-3.5" />
            </button>
          </DropdownTrigger>
          <DropdownContent align="start">
            <DropdownItem onSelect={() => acciones.onRenombrar(p)}>
              <Pencil /> Editar embudo
            </DropdownItem>
            <DropdownItem onSelect={() => acciones.onBorrar(p)} className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger">
              <Trash2 /> Eliminar embudo
            </DropdownItem>
          </DropdownContent>
        </DropdownMenu>
      ) : null}
      {/* Separador fino entre pestañas sin elegir, como en Chrome. */}
      {!activa ? <span aria-hidden className="absolute top-2.5 right-0 bottom-2.5 w-px bg-border group-hover:hidden" /> : null}
    </div>
  );
  if (!puedeAdministrar) return pestana;
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{pestana}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="z-50 min-w-48 animate-fade-in rounded-xl border border-border bg-surface p-1 shadow-pop">
          <ContextMenu.Item className={claseItemContexto} onSelect={() => acciones.onRenombrar(p)}>
            <Pencil /> Editar embudo
          </ContextMenu.Item>
          <ContextMenu.Item className={cn(claseItemContexto, "text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger")} onSelect={() => acciones.onBorrar(p)}>
            <Trash2 /> Eliminar embudo
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/**
 * Los embudos como pestañas, al estilo de las del navegador. Quien administra (dueño y administrador) puede crear
 * con «+», cambiar el nombre o eliminar (clic derecho) y reordenar arrastrando una pestaña mantenida pulsada.
 * Se pueden eliminar todos los embudos.
 */
export function SelectorDeEmbudos({ pipelines, activoId, onElegir, extra, crearPedido, linea, onLinea }: { /** Número elegido en el filtro «Línea» (vive en la página para ocultar el tablero si ese número no tiene embudo). */ linea: string; onLinea: (v: string) => void; pipelines: Pipeline[]; activoId: string; onElegir: (id: string) => void; extra?: ReactNode; /** Cada vez que sube este número se abre «Nuevo embudo» (lo usa el estado vacío de la página). */ crearPedido?: number }) {
  const account = useActiveAccount();
  const puedeAdministrar = account?.role === "OWNER" || account?.role === "ADMIN";
  const { createPipeline, updatePipeline, deletePipeline } = usePipelineMutations();
  const { data: canales } = useChannels();
  const [numero, setNumero] = useState("");
  const [dialogoElegido, setDialogo] = useState<{ tipo: "crear" | "renombrar" | "borrar"; p?: Pipeline } | null>(null);
  // Una petición de «Nuevo embudo» desde fuera abre el diálogo hasta que se cierra.
  const [pedidoAtendido, setPedidoAtendido] = useState(0);
  const dialogo: { tipo: "crear" | "renombrar" | "borrar"; p?: Pipeline } | null = crearPedido && crearPedido !== pedidoAtendido ? { tipo: "crear" } : dialogoElegido;
  const [nombre, setNombre] = useState("");
  const [tipoEmbudo, setTipoEmbudo] = useState<"SALES" | "FREE">("SALES");
  // «Línea»: ver solo el embudo de un número (o los que no tienen número).
  const visibles = linea === "" ? pipelines : pipelines.filter((p) => (linea === "sin" ? !p.channelId : p.channelId === linea));
  // Todos los números de la cuenta, tengan o no embudo (así se ve cuáles faltan).
  const lineas = canales ?? [];
  const haySinNumero = pipelines.some((p) => !p.channelId);
  const cambiarLinea = (v: string) => {
    onLinea(v);
    const lista = v === "" ? pipelines : pipelines.filter((p) => (v === "sin" ? !p.channelId : p.channelId === v));
    if (lista.length && !lista.some((p) => p.id === activoId)) onElegir(lista[0].id);
  };

  const cerrar = () => {
    setDialogo(null);
    setPedidoAtendido(crearPedido ?? 0);
    setNombre("");
    setNumero("");
    setTipoEmbudo("SALES");
  };
  const acciones: AccionesDePestana = {
    onRenombrar: (p) => {
      setNombre(p.name);
      setNumero(p.channelId ?? "");
      setDialogo({ tipo: "renombrar", p });
    },
    onBorrar: (p) => setDialogo({ tipo: "borrar", p }),
  };

  function guardar() {
    if (!nombre.trim()) return;
    if (dialogo?.tipo === "crear") createPipeline.mutate({ name: nombre.trim(), channelId: numeroSel || null, kind: tipoEmbudo }, { onSuccess: (lista) => (onElegir(lista[lista.length - 1].id), cerrar()) });
    else if (dialogo?.p) updatePipeline.mutate({ id: dialogo.p.id, name: nombre.trim(), channelId: numeroSel || null }, { onSuccess: cerrar });
  }

  // Un número solo puede tener un embudo: se ofrecen los que están libres (y, al editar, el propio del embudo).
  const libres = (canales ?? []).filter((c) => !pipelines.some((p) => p.channelId === c.id && p.id !== dialogo?.p?.id));
  // Si el filtro «Línea» está en un número sin embudo, ese número viene elegido al crear.
  const numeroSel = numero || (dialogo?.tipo === "crear" && linea && linea !== "sin" && libres.some((c) => c.id === linea) ? linea : "");
  const sinNumerosLibres = dialogo?.tipo === "crear" && !!canales?.length && !libres.length;
  const faltaNumero = dialogo?.tipo === "crear" && libres.length > 0 && !numeroSel;
  const aBorrar = dialogo?.tipo === "borrar" ? dialogo.p : undefined;
  const cuantas = aBorrar?._count?.opportunities ?? 0;

  return (
    <div className="flex flex-wrap items-end gap-1 border-b border-border" role="tablist" aria-label="Embudos de venta">
      <div className="flex min-w-0 items-end overflow-x-auto pt-1 [scrollbar-width:none]">
        {visibles.map((p) => (
          <Pestana key={p.id} p={p} activa={p.id === activoId} puedeAdministrar={puedeAdministrar} onElegir={() => onElegir(p.id)} acciones={acciones} />
        ))}
      </div>
      {puedeAdministrar ? (
        <button
          type="button"
          onClick={() => {
            setNumero(linea && linea !== "sin" && !pipelines.some((p) => p.channelId === linea) ? linea : "");
            setDialogo({ tipo: "crear" });
          }}
          aria-label="Nuevo embudo"
          title="Nuevo embudo"
          className="mb-1 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-foreground/10 hover:text-foreground"
        >
          <Plus className="size-4" />
        </button>
      ) : null}
      {lineas.length > 0 ? (
        <Select value={linea} onChange={(e) => cambiarLinea(e.target.value)} className="mr-1 mb-1 h-9 w-full shrink-0 md:ml-auto md:w-72 border-2 border-foreground/30 bg-surface text-[13.5px] font-semibold" aria-label="Línea">
          <option value="">Línea: todas</option>
          {lineas.map((c) => (
            <option key={c.id} value={c.id}>
              {CHANNEL_META[c.type].label} · {c.displayIdentifier ?? c.name}
              {pipelines.some((p) => p.channelId === c.id) ? "" : " (sin embudo)"}
            </option>
          ))}
          {haySinNumero ? <option value="sin">Sin número</option> : null}
        </Select>
      ) : null}
      {extra}

      <Dialog
        open={dialogo?.tipo === "crear" || dialogo?.tipo === "renombrar"}
        onOpenChange={(v) => !v && cerrar()}
        title={dialogo?.tipo === "crear" ? "Nuevo embudo" : "Editar embudo"}
        description={dialogo?.tipo === "crear" ? "Cada número tiene un solo embudo. Nace con las etapas de siempre (Nuevo, Calificado, Propuesta…) y luego las puedes ajustar." : "Un número solo puede tener un embudo."}
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!nombre.trim() || sinNumerosLibres || faltaNumero}
              loading={createPipeline.isPending || updatePipeline.isPending}
              onClick={guardar}
            >
              {dialogo?.tipo === "crear" ? "Crear" : "Guardar"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Ej.: Postventa, Alianzas…" aria-label="Nombre del embudo" onKeyDown={(e) => e.key === "Enter" && nombre.trim() && !sinNumerosLibres && !faltaNumero && guardar()} />
          {dialogo?.tipo === "crear" ? (
            <Field label="Tipo de embudo">
              <div role="radiogroup" aria-label="Tipo de embudo" className="grid gap-2">
                {([
                  ["SALES", "Ventas", "Oportunidades con dinero, probabilidad y cierre ganado o perdido."],
                  ["FREE", "Libre", "Para procesos (por responder, envíos masivos…). Sin dinero ni probabilidad, y puedes sumarle columnas de venta."],
                ] as const).map(([valor, titulo, ayuda]) => (
                  <label key={valor} className={cn("flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-left transition", tipoEmbudo === valor ? "border-brand bg-brand-soft" : "border-border hover:bg-foreground/[0.04]")}>
                    <input type="radio" name="tipo-de-embudo" value={valor} checked={tipoEmbudo === valor} onChange={() => setTipoEmbudo(valor)} className="mt-1 accent-[var(--color-primary,#e11d2e)]" />
                    <span>
                      <span className="block text-[13.5px] font-semibold">{titulo}</span>
                      <span className="block text-[12px] text-muted">{ayuda}</span>
                    </span>
                  </label>
                ))}
              </div>
            </Field>
          ) : null}
          {sinNumerosLibres ? (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">Todos tus números ya tienen su embudo. Conecta otro número o elimina un embudo para crear uno nuevo.</p>
          ) : canales?.length ? (
            <Field label="Número del embudo">
              <Select value={numeroSel} onChange={(e) => setNumero(e.target.value)} aria-label="Número del embudo">
                <option value="">{dialogo?.tipo === "crear" ? "Elige un número…" : "Sin número"}</option>
                {libres.map((c) => (
                  <option key={c.id} value={c.id}>
                    {CHANNEL_META[c.type].label} · {c.displayIdentifier ?? c.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={dialogo?.tipo === "borrar"}
        onOpenChange={(v) => !v && cerrar()}
        title={`¿Eliminar «${aBorrar?.name ?? ""}»?`}
        description={
          cuantas > 0
            ? `Tiene ${cuantas} ${cuantas === 1 ? "oportunidad" : "oportunidades"}: se eliminan junto con el embudo. Los contactos y sus chats NO se borran. No se puede deshacer.`
            : "El embudo está vacío. No se puede deshacer."
        }
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={deletePipeline.isPending}
              onClick={() => {
                if (!aBorrar) return;
                const indice = pipelines.findIndex((p) => p.id === aBorrar.id);
                deletePipeline.mutate(aBorrar.id, {
                  onSuccess: (lista) => {
                    if (aBorrar.id === activoId) onElegir(lista[Math.min(indice, lista.length - 1)]?.id ?? "");
                    cerrar();
                  },
                });
              }}
            >
              Eliminar
            </Button>
          </>
        }
      />
    </div>
  );
}
