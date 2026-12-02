"use client";

import { useEffect } from "react";

/**
 * Al abrir una conversación se cierran los avisos del dispositivo que hablan de ella (mensajes, asignación,
 * contacto nuevo...), como hace WhatsApp: ya los vio. No pide permisos ni falla si el navegador no lo permite.
 */
export function useCloseConversationNotices(conversationId: string | undefined, pending = 0) {
  useEffect(() => {
    if (!conversationId || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    void (async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration || cancelled) return;
        const notices = await registration.getNotifications();
        for (const notice of notices) {
          const data = notice.data as { conversationId?: string | null } | null;
          if (data?.conversationId === conversationId) notice.close();
        }
      } catch {
        // Sin soporte o sin registro: los avisos simplemente se quedan hasta que la persona los toque.
      }
    })();
    return () => {
      cancelled = true;
    };
    // `pending` vuelve a correrlo cuando llega otro mensaje con la conversación abierta.
  }, [conversationId, pending]);
}
