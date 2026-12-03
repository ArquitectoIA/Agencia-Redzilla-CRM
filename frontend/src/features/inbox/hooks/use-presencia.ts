"use client";

import { useEffect, useState } from "react";
import { connectRealtime, getSocket } from "@/lib/realtime/socket";
import { useSession } from "@/features/auth/store/session.store";

/** Cada cuánto se renueva «sigo aquí» (el servidor olvida a quien no renueva en 45 s). */
const LATIDO_MS = 20_000;
/** «Está escribiendo» se apaga solo si no llegan más teclas. */
const ESCRIBIENDO_MS = 6_000;
/** Mínimo entre dos avisos de «escribiendo». */
const ENTRE_AVISOS_MS = 3_000;

export interface QuienMira {
  userId: string;
  escribiendo: boolean;
}

/** Texto corto de quién más está en el chat; vacío si nadie. `nombre` resuelve el nombre de cada persona del equipo. */
export function textoDePresencia(otros: QuienMira[], nombre: (userId: string) => string): string {
  if (!otros.length) return "";
  const escribiendo = otros.filter((o) => o.escribiendo);
  if (escribiendo.length) {
    const quienes = escribiendo.map((o) => nombre(o.userId));
    return quienes.length === 1 ? `${quienes[0]} está escribiendo…` : `${quienes.join(" y ")} están escribiendo…`;
  }
  const primero = nombre(otros[0].userId);
  if (otros.length === 1) return `${primero} está viendo este chat`;
  return `${primero} y ${otros.length - 1} más están viendo este chat`;
}

/**
 * Avisa al equipo que estoy viendo esta conversación (mientras la pestaña esté a la vista) y devuelve quién más la está
 * viendo o escribiendo. Es solo una señal en tiempo real: no se guarda nada ni bloquea a nadie.
 */
export function usePresenciaDeConversacion(conversationId: string): QuienMira[] {
  const token = useSession((s) => s.accessToken);
  const acc = useSession((s) => s.activeAccountId);
  const yo = useSession((s) => s.user?.id);
  const [estado, setEstado] = useState<{ conversationId: string; otros: { userId: string; hasta: number }[]; ahora: number } | null>(null);

  useEffect(() => {
    if (!token || !acc) return;
    const socket = connectRealtime(token, acc);
    const avisar = (id: string | null) => socket.emit("conversation.focus", { conversationId: id });
    const aVista = () => document.visibilityState === "visible";
    const entrar = () => avisar(aVista() ? conversationId : null);
    const alCambiarVisibilidad = () => entrar();
    const alLlegar = (p: { conversationId: string; viewers: { userId: string; typing: boolean }[] }) => {
      if (p.conversationId !== conversationId) return;
      const ahora = Date.now();
      setEstado({
        conversationId,
        ahora,
        otros: p.viewers.filter((v) => v.userId !== yo).map((v) => ({ userId: v.userId, hasta: v.typing ? ahora + ESCRIBIENDO_MS : 0 })),
      });
    };

    entrar();
    const latido = window.setInterval(entrar, LATIDO_MS);
    socket.on("connect", entrar);
    socket.on("conversation.presence", alLlegar);
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => {
      window.clearInterval(latido);
      socket.off("connect", entrar);
      socket.off("conversation.presence", alLlegar);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      avisar(null);
    };
  }, [token, acc, yo, conversationId]);

  // «Escribiendo» se apaga solo: el servidor solo avisa cuando algo cambia.
  const hastaMasLejano = estado?.otros.reduce((m, o) => Math.max(m, o.hasta), 0) ?? 0;
  useEffect(() => {
    if (!hastaMasLejano) return;
    const espera = Math.max(0, hastaMasLejano - Date.now()) + 50;
    const t = window.setTimeout(() => setEstado((e) => (e ? { ...e, ahora: Date.now() } : e)), espera);
    return () => window.clearTimeout(t);
  }, [hastaMasLejano]);

  if (!estado || estado.conversationId !== conversationId) return [];
  return estado.otros.map((o) => ({ userId: o.userId, escribiendo: o.hasta > estado.ahora }));
}

let ultimoAviso = 0;
/** La persona está escribiendo en esta conversación: se avisa (como mucho cada 3 s). */
export function anunciarEscribiendo(conversationId: string) {
  const ahora = Date.now();
  if (ahora - ultimoAviso < ENTRE_AVISOS_MS) return;
  ultimoAviso = ahora;
  getSocket()?.emit("conversation.focus", { conversationId, typing: true });
}
