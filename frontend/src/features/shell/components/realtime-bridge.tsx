"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { connectRealtime } from "@/lib/realtime/socket";
import { useSession } from "@/features/auth/store/session.store";
import { inboxKeys } from "@/features/inbox/hooks/use-inbox";
import type { ConversationListItem, Message } from "@/features/inbox/types";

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

    const onMessage = (m: Message) => {
      qc.setQueryData<Message[]>(inboxKeys.messages(acc, m.conversationId), (old) => {
        if (!old) return old;
        if (old.some((x) => x.id === m.id)) return old.map((x) => (x.id === m.id ? m : x));
        // Reemplaza el optimista equivalente si existe.
        const withoutTemp = old.filter((x) => !(x.optimistic && x.body === m.body && m.senderType === "USER"));
        return [...withoutTemp, m];
      });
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
    };
    const onConversationDeleted = () => {
      qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
      qc.invalidateQueries({ queryKey: inboxKeys.counts(acc) });
    };
    const onOpportunity = () => qc.invalidateQueries({ queryKey: ["pipeline", acc] });
    const onTask = () => qc.invalidateQueries({ queryKey: ["tasks", acc] });
    const onPresence = () => qc.invalidateQueries({ queryKey: ["members", acc] });
    const onNotification = (n: { title: string; body: string; conversationId?: string }) => {
      toast(n.title, {
        description: n.body,
        action: n.conversationId ? { label: "Abrir", onClick: () => router.push(`/bandeja/${n.conversationId}`) } : undefined,
      });
    };

    // Al (re)conectar, la presencia cambia en el servidor: refrescamos el equipo.
    socket.on("connect", onPresence);
    socket.on("message.created", onMessage);
    socket.on("message.updated", onMessage);
    socket.on("message.reaction", onReaction);
    socket.on("conversation.updated", onConversation);
    socket.on("conversation.deleted", onConversationDeleted);
    socket.on("opportunity.updated", onOpportunity);
    socket.on("task.updated", onTask);
    socket.on("presence.updated", onPresence);
    socket.on("notification", onNotification);
    return () => {
      socket.off("connect", onPresence);
      socket.off("message.created", onMessage);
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
