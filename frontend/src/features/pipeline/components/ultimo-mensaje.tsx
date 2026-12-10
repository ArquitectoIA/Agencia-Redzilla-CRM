"use client";

import { ArrowDownLeft, ArrowUpRight, Bot, StickyNote } from "lucide-react";
import { useMemberMap } from "@/features/team";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BoardCard } from "../types";

const TEXTO_POR_TIPO: Record<string, string> = {
  IMAGE: "📷 Imagen",
  AUDIO: "🎤 Audio",
  VIDEO: "🎥 Video",
  DOCUMENT: "📄 Documento",
  TEMPLATE: "📨 Plantilla",
  LOCATION: "📍 Ubicación",
  INTERACTIVE: "🔘 Mensaje con opciones",
  UNSUPPORTED: "Mensaje no compatible",
};

/** Qué se ve del mensaje: el texto, o el tipo de archivo (con el texto que lo acompañe, si lo tiene). */
export function textoDelMensaje(m: NonNullable<BoardCard["lastMessage"]>): string {
  const tipo = TEXTO_POR_TIPO[m.type];
  if (!tipo) return m.preview || "(vacío)";
  return m.preview ? `${tipo} · ${m.preview}` : tipo;
}

/** Quién escribió el último mensaje del chat y cómo llamarlo: `tipo` decide el color y `quien` el nombre corto. */
export function autorDelMensaje(card: BoardCard, miembros: ReturnType<typeof useMemberMap>) {
  const m = card.lastMessage;
  if (!m) return null;
  const nota = m.type === "NOTE";
  const tipo = nota ? "nota" : m.senderType === "CONTACT" ? "cliente" : m.senderType === "AI" ? "ia" : "asesor";
  const asesor = m.senderUserId ? miembros.get(m.senderUserId) : undefined;
  const quien = nota ? "Nota interna" : tipo === "cliente" ? (card.person.name?.split(" ")[0] ?? "Cliente") : tipo === "ia" ? "IA" : m.senderType === "SYSTEM" ? "Sistema" : (asesor?.name.split(" ")[0] ?? "Equipo");
  return { tipo: tipo as "nota" | "cliente" | "ia" | "asesor", quien };
}

/**
 * El último mensaje del chat a simple vista: quién lo escribió (cliente, IA, un asesor con su nombre o una nota interna),
 * con color propio, el texto y hace cuánto.
 */
export function UltimoMensaje({ card }: { card: BoardCard }) {
  const miembros = useMemberMap();
  const m = card.lastMessage;
  if (!m) return null;
  const nota = m.type === "NOTE";
  const delCliente = !nota && m.senderType === "CONTACT";
  const deIA = !nota && m.senderType === "AI";
  const asesor = m.senderUserId ? miembros.get(m.senderUserId) : undefined;
  const quien = nota ? "Nota interna" : delCliente ? (card.person.name?.split(" ")[0] ?? "Cliente") : deIA ? "IA" : m.senderType === "SYSTEM" ? "Sistema" : (asesor?.name.split(" ")[0] ?? "Equipo");
  const Icono = nota ? StickyNote : deIA ? Bot : delCliente ? ArrowDownLeft : ArrowUpRight;
  const tono = nota ? "border-warning bg-warning/10 text-warning" : delCliente ? "border-foreground/30 bg-surface-2 text-foreground" : deIA ? "border-violet-500 bg-violet-500/10 text-violet-600" : "border-success bg-success/10 text-success";
  return (
    <div className={cn("mt-2.5 rounded-lg border-l-[3px] px-2.5 py-1.5", tono)} title={`${delCliente ? "Escribió el cliente" : deIA ? "Respondió la IA" : nota ? "Nota interna del equipo" : "Respondió un asesor"}: ${textoDelMensaje(m)}`}>
      <p className="flex items-center gap-1 text-[11px] font-bold">
        <Icono className="size-3 shrink-0" />
        <span className="truncate">{delCliente ? `${quien} escribió` : deIA ? "IA respondió" : nota ? quien : `${quien} respondió`}</span>
        <span className="ml-auto shrink-0 font-medium opacity-80">{timeAgo(m.createdAt)}</span>
      </p>
      <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug break-words text-foreground">{textoDelMensaje(m)}</p>
    </div>
  );
}

/** Avisos de la tarjeta: cliente sin respuesta, tarea vencida o ausente. `nivel` pinta el borde izquierdo de la tarjeta. */
export function avisosDeTarjeta(card: BoardCard, abierta: boolean, ahora = Date.now()) {
  const avisos: { texto: string; tono: "rojo" | "ambar" | "gris"; titulo: string }[] = [];
  let nivel: 0 | 1 | 2 = card.isStale ? 1 : 0;
  if (!abierta) return { avisos, nivel: 0 as const };
  const m = card.lastMessage;
  if (m && m.senderType === "CONTACT" && m.type !== "NOTE") {
    const horas = (ahora - new Date(m.createdAt).getTime()) / 3_600_000;
    if (horas >= 1) {
      const texto = horas >= 48 ? `${Math.floor(horas / 24)} d` : horas >= 24 ? "1 d" : `${Math.floor(horas)} h`;
      avisos.push({ texto: `Sin respuesta · ${texto}`, tono: horas >= 24 ? "rojo" : "ambar", titulo: "El cliente escribió y nadie le ha respondido" });
      nivel = Math.max(nivel, horas >= 24 ? 2 : 1) as 0 | 1 | 2;
    }
  }
  if (card.nextTask) {
    const vence = new Date(card.nextTask.dueAt).getTime();
    if (vence < ahora) {
      avisos.push({ texto: "Tarea vencida", tono: "rojo", titulo: `Tarea: ${card.nextTask.title}` });
      nivel = 2;
    }
  } else {
    avisos.push({ texto: "Sin tarea", tono: "gris", titulo: "Este contacto no tiene ninguna tarea pendiente" });
  }
  return { avisos, nivel };
}
