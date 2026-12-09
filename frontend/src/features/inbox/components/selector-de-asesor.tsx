"use client";

import { useState } from "react";
import { Check, ChevronDown, UserMinus, UserPlus } from "lucide-react";
import { Avatar } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { PRESENCE_COLOR, PRESENCE_LABEL, useMembers } from "@/features/team";
import { cn } from "@/lib/utils";
import { useConteoPorAsesor } from "../hooks/use-inbox";

const textoDeChats = (n: number) => (n === 0 ? "Sin chats" : n === 1 ? "1 chat" : `${n} chats`);

/** Un asesor en la lista: foto con su estado, nombre, cuántos chats lleva y una marca si es el de este chat. */
function Fila({ nombre, detalle, estado, chats, actual, etiquetaYo }: { nombre: string; detalle: string; estado?: string; chats?: number; actual: boolean; etiquetaYo?: boolean }) {
  return (
    <>
      <span className="relative shrink-0">
        <Avatar name={nombre} size={32} />
        {estado ? <span aria-hidden className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface" style={{ background: estado }} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 font-semibold">
          <span className="truncate">{nombre}</span>
          {etiquetaYo ? <span className="shrink-0 rounded-full bg-info/12 px-1.5 py-px text-[10px] font-bold text-info">Tú</span> : null}
        </span>
        <span className="block truncate text-[11px] font-normal text-muted">{detalle}</span>
      </span>
      {chats != null ? <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", chats === 0 ? "bg-surface-2 text-muted" : "bg-info/12 text-info")}>{textoDeChats(chats)}</span> : null}
      {actual ? <Check aria-label="Asignada" className="size-4 shrink-0 text-brand" /> : <span className="size-4 shrink-0" />}
    </>
  );
}

/**
 * Quién atiende este chat. Arriba, «Asignármela a mí»; si se puede asignar a otros, el equipo con su estado y los chats
 * abiertos que lleva cada uno (datos reales); y al final, «Sin asignar».
 */
export function SelectorDeAsesor({
  asignadoA,
  tieneAsesor,
  yo,
  puedeAsignarAOtros,
  onAsignar,
}: {
  asignadoA: { id: string; name: string } | undefined;
  /** El chat tiene asesor, aunque aún no sepamos su nombre (el equipo carga aparte). */
  tieneAsesor: boolean;
  yo: { id: string; name: string } | null | undefined;
  puedeAsignarAOtros: boolean;
  onAsignar: (userId: string | null) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const { data: equipo } = useMembers();
  const { data: conteo } = useConteoPorAsesor(abierto);
  const miembroYo = yo ? equipo?.members.find((m) => m.userId === yo.id) : undefined;
  const otros = puedeAsignarAOtros ? (equipo?.members ?? []).filter((m) => m.isActive && ["ADVISOR", "MANAGER"].includes(m.role) && m.userId !== yo?.id) : [];
  const chatsDe = (id: string) => (conteo ? (conteo[id] ?? 0) : undefined);
  // Con asesor pero sin nombre conocido (el equipo aún no carga, o ya no está en la lista): se dice que está asignada.
  const esYo = !!asignadoA && asignadoA.id === yo?.id;
  const titulo = asignadoA ? `Asignada a ${asignadoA.name}` : tieneAsesor ? "Asignada" : "Sin asignar";

  return (
    <DropdownMenu open={abierto} onOpenChange={setAbierto}>
      <DropdownTrigger asChild>
        <Button
          size="sm"
          variant="secondary"
          // Con asesor: pastilla azul con su foto, bien a la vista. Sin asesor: borde discontinuo ámbar que pide que alguien lo tome.
          className={cn("max-w-48 border-[1.5px] px-2 font-semibold", tieneAsesor ? "border-info/50 bg-info/10 text-info hover:bg-info/15" : "border-dashed border-[#d97706] bg-warning/10 text-[#b45309] hover:bg-warning/15 dark:text-warning")}
          aria-label={asignadoA ? `Asignada a ${asignadoA.name}` : tieneAsesor ? "Asignada" : "Asignar"}
          title={titulo}
        >
          {asignadoA ? <Avatar name={asignadoA.name} size={24} /> : <UserPlus />}
          <span className="hidden truncate min-[1536px]:inline">{asignadoA ? (esYo ? "Tú" : asignadoA.name.trim().split(" ")[0] || "Asignada") : tieneAsesor ? "Asignada" : "Asignar"}</span>
          <ChevronDown className="hidden size-3.5 opacity-70 min-[1536px]:block" />
        </Button>
      </DropdownTrigger>
      <DropdownContent align="end" className="w-80">
        <DropdownLabel>Asignar conversación</DropdownLabel>
        {yo ? (
          <DropdownItem className="gap-3 py-2" onSelect={() => onAsignar(yo.id)}>
            <Fila nombre={yo.name} detalle="Quedármela yo" estado={miembroYo ? PRESENCE_COLOR[miembroYo.presence] : undefined} chats={chatsDe(yo.id)} actual={asignadoA?.id === yo.id} etiquetaYo />
          </DropdownItem>
        ) : null}
        {otros.length ? (
          <>
            <DropdownSeparator />
            <DropdownLabel>Equipo</DropdownLabel>
            <div className="max-h-64 overflow-y-auto">
              {otros.map((m) => (
                <DropdownItem key={m.userId} className="gap-3 py-2" onSelect={() => onAsignar(m.userId)}>
                  <Fila nombre={m.name} detalle={`${PRESENCE_LABEL[m.presence]} · ${m.role === "MANAGER" ? "Gerente" : "Asesor"}`} estado={PRESENCE_COLOR[m.presence]} chats={chatsDe(m.userId)} actual={asignadoA?.id === m.userId} />
                </DropdownItem>
              ))}
            </div>
          </>
        ) : null}
        {puedeAsignarAOtros ? (
          <>
            <DropdownSeparator />
            <DropdownItem className="gap-3 py-2" disabled={!tieneAsesor} onSelect={() => onAsignar(null)}>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
                <UserMinus className="size-4" />
              </span>
              <span className="min-w-0 flex-1 font-semibold">Sin asignar</span>
              {!tieneAsesor ? <Check aria-label="Sin asignar" className="size-4 shrink-0 text-brand" /> : <span className="size-4 shrink-0" />}
            </DropdownItem>
          </>
        ) : null}
      </DropdownContent>
    </DropdownMenu>
  );
}
