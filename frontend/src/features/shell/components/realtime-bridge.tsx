"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { connectRealtime } from "@/lib/realtime/socket";
import { useSession } from "@/features/auth/store/session.store";
import { aplicarAviso, broadcastsKeys, type BroadcastNotice } from "@/features/broadcasts";
import { inboxKeys } from "@/features/inbox/hooks/use-inbox";
import { inboxService } from "@/features/inbox/api/inbox.service";
import { combinarMensaje, mezclarMensajes } from "@/features/inbox/lib/mensajes";
import { debeSonar, prepararSonido, sonarMensaje } from "@/features/inbox/lib/sonido";
import { useBarra } from "../store/barra.store";
import { useLlamadasStore, type AvisoDeCambioDeLlamada, type AvisoDeLlamadaEntrante } from "@/features/calls";
import { pushService } from "@/features/push/api/push.service";
import type { ConversationListItem, Message } from "@/features/inbox/types";

/** Cuándo sonó por última vez el tono, en general y por chat (para no sonar en ráfaga). */
let ultimoTonoGeneral: number | null = null;
const ultimoTonoPorChat = new Map<string, number>();

/**
 * Puente entre Socket.IO y la caché de TanStack Query: los eventos del servidor
 * actualizan o invalidan las consultas, y la UI se refresca sola.
 */
export function RealtimeBridge() {
  const token = useSession((s) => s.accessToken);
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    if (!token || !acc) return;
    const socket = connectRealtime(token, acc);
    // El navegador solo deja sonar tras un gesto de la persona: el primer toque prepara el audio.
    window.addEventListener("pointerdown", prepararSonido, { once: true });
    window.addEventListener("keydown", prepararSonido, { once: true });

    const onMessage = (m: Message) => {
      qc.setQueryData<Message[]>(inboxKeys.messages(acc, m.conversationId), (old) => {
        if (!old) return old;
        // Se junta con lo que ya había: un aviso de estado no trae el archivo ni el nombre y no debe borrarlos.
        if (old.some((x) => x.id === m.id)) return old.map((x) => (x.id === m.id ? combinarMensaje(x, m) : x));
        // Reemplaza el optimista equivalente si existe.
        const withoutTemp = old.filter((x) => !(x.optimistic && x.body === m.body && m.senderType === "USER"));
        return [...withoutTemp, m];
      });
    };
    // Suena el tono si llegó un mensaje de un contacto y nada lo calla. Si no se puede saber si el chat está silenciado
    // o si hay silencio general, no suena: mejor callar que sonar sobre algo que la persona silenció.
    const sonarSiCorresponde = async (m: Message) => {
      if (m.direction !== "INBOUND" || m.senderType !== "CONTACT") return;
      // El interruptor «Notificaciones» de la barra de arriba apaga el tono.
      if (!useBarra.getState().activas.notificaciones) return;
      try {
        const abiertaYVisible = window.location.pathname.includes(`/bandeja/${m.conversationId}`) && document.visibilityState === "visible";
        if (abiertaYVisible) return;
        const prefs = await qc.fetchQuery({ queryKey: ["push-preferences", acc], queryFn: pushService.preferences, staleTime: 30_000 });
        const silencioTotal = prefs.items.find((i) => i.key === "silencio")?.value === "ON";
        if (silencioTotal) return;
        const chat = await qc.fetchQuery({ queryKey: inboxKeys.detail(acc, m.conversationId), queryFn: () => inboxService.get(m.conversationId), staleTime: 15_000 });
        const ahora = Date.now();
        const suena = debeSonar({
          mensaje: m,
          abiertaYVisible,
          chatSilenciado: !!chat.muted,
          silencioTotal,
          ahora,
          ultimoGeneral: ultimoTonoGeneral,
          ultimoDelChat: ultimoTonoPorChat.get(m.conversationId) ?? null,
        });
        if (!suena) return;
        ultimoTonoGeneral = ahora;
        ultimoTonoPorChat.set(m.conversationId, ahora);
        sonarMensaje();
      } catch {
        /* Sin datos suficientes para decidir: no suena. */
      }
    };
    const onMessageCreated = (m: Message) => {
      onMessage(m);
      void sonarSiCorresponde(m);
    };
    // La persona reaccionó a un mensaje (o quitó su reacción): se actualiza solo ese mensaje.
    const onReaction = (r: { conversationId: string; messageId: string; reactions: NonNullable<Message["reactions"]> }) => {
      qc.setQueryData<Message[]>(inboxKeys.messages(acc, r.conversationId), (old) => old?.map((x) => (x.id === r.messageId ? { ...x, reactions: r.reactions } : x)));
    };
    const onConversation = (c: ConversationListItem) => {
      qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
      qc.invalidateQueries({ queryKey: inboxKeys.counts(acc) });
      // El aviso trae el contador compartido del equipo; lo que se muestra es el personal, que viene del servidor.
      const compartido: Partial<ConversationListItem> = { ...c };
      delete compartido.unreadCount;
      qc.setQueryData(inboxKeys.detail(acc, c.id), (old: object | undefined) => (old ? { ...old, ...compartido } : old));
      qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, c.id) });
      // El mensaje programado de este chat pudo cambiar (el cliente respondió, salió o falló).
      qc.invalidateQueries({ queryKey: ["inbox", acc, "siguiente-mensaje", c.id] });
      // La IA pudo dejar, reemplazar o resolver su propuesta de respuesta en este chat.
      qc.invalidateQueries({ queryKey: ["inbox", acc, "propuesta-ia", c.id] });
      // Y la lista de chats que la tienen esperando.
      qc.invalidateQueries({ queryKey: ["inbox", acc, "propuestas-pendientes"] });
    };
    const onConversationDeleted = () => {
      qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
      qc.invalidateQueries({ queryKey: inboxKeys.counts(acc) });
    };
    const onOpportunity = () => qc.invalidateQueries({ queryKey: ["pipeline", acc] });
    const onTask = () => qc.invalidateQueries({ queryKey: ["tasks", acc] });
    // Los números de una difusión cambian en la lista sin recargar; al reconectar se piden de nuevo por si se perdió un aviso.
    const onBroadcast = (n: BroadcastNotice) => void aplicarAviso(qc, acc, n);
    const onBroadcastsResync = () => qc.invalidateQueries({ queryKey: broadcastsKeys.list(acc) });
    const onPresence = () => qc.invalidateQueries({ queryKey: ["members", acc] });
    const onNotification = (n: { title: string; body: string; conversationId?: string }) => {
      toast(n.title, {
        description: n.body,
        action: n.conversationId ? { label: "Abrir", onClick: () => router.push(`/bandeja/${n.conversationId}`) } : undefined,
      });
    };

    // Llamadas de WhatsApp: suena para quien puede contestar (el observador no las recibe); lo que cambia o termina se quita o se marca.
    const puedeContestar = () => useSession.getState().user?.accounts.find((a) => a.id === acc)?.role !== "VIEWER";
    const onLlamada = (a: AvisoDeLlamadaEntrante) => {
      if (!puedeContestar()) return;
      useLlamadasStore.getState().llega(a);
      qc.invalidateQueries({ queryKey: ["calls", acc] });
    };
    const onLlamadaCambia = (c: AvisoDeCambioDeLlamada) => {
      useLlamadasStore.getState().cambia(c, useSession.getState().user?.id);
      qc.invalidateQueries({ queryKey: ["calls", acc] });
    };

    // Si la conexión se cae y vuelve, los avisos de ese rato se perdieron: se piden de nuevo los chats, los contadores y lo último de
    // cada chat abierto (sin tirar el historial ya cargado). Sin esto, un mensaje nuevo solo aparecía al cambiar de chat.
    const alReconectar = () => {
      qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
      qc.invalidateQueries({ queryKey: inboxKeys.counts(acc) });
      for (const [key] of qc.getQueriesData<Message[]>({ queryKey: ["inbox", acc, "messages"] })) {
        const id = String(key[3]);
        qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, id) });
        inboxService
          .messages(id)
          .then((ultimos) => qc.setQueryData<Message[]>(key, (old) => (old ? mezclarMensajes(old, ultimos) : old)))
          .catch(() => {
            /* Sin red todavía: se vuelve a intentar en la próxima reconexión. */
          });
      }
    };
    socket.io.on("reconnect", alReconectar);

    // Al (re)conectar, la presencia cambia en el servidor: refrescamos el equipo.
    socket.on("connect", onPresence);
    socket.on("connect", onBroadcastsResync);
    socket.on("broadcast.updated", onBroadcast);
    socket.on("message.created", onMessageCreated);
    socket.on("message.updated", onMessage);
    socket.on("message.reaction", onReaction);
    socket.on("conversation.updated", onConversation);
    socket.on("conversation.deleted", onConversationDeleted);
    socket.on("opportunity.updated", onOpportunity);
    socket.on("task.updated", onTask);
    socket.on("presence.updated", onPresence);
    socket.on("notification", onNotification);
    socket.on("call.incoming", onLlamada);
    socket.on("call.updated", onLlamadaCambia);
    return () => {
      // Lo que sonaba era de la cuenta o la sesión que se deja.
      useLlamadasStore.getState().limpia();
      socket.off("call.incoming", onLlamada);
      socket.off("call.updated", onLlamadaCambia);
      window.removeEventListener("pointerdown", prepararSonido);
      window.removeEventListener("keydown", prepararSonido);
      socket.io.off("reconnect", alReconectar);
      socket.off("connect", onPresence);
      socket.off("connect", onBroadcastsResync);
      socket.off("broadcast.updated", onBroadcast);
      socket.off("message.created", onMessageCreated);
      socket.off("message.updated", onMessage);
      socket.off("message.reaction", onReaction);
      socket.off("conversation.updated", onConversation);
      socket.off("conversation.deleted", onConversationDeleted);
      socket.off("opportunity.updated", onOpportunity);
      socket.off("task.updated", onTask);
      socket.off("presence.updated", onPresence);
      socket.off("notification", onNotification);
    };
  }, [token, acc, qc, router]);

  return null;
}
