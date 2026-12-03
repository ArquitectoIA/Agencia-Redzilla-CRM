"use client";

import { useEffect } from "react";
import { useInboxCounts } from "@/features/inbox/hooks/use-inbox";

type BadgingNavigator = Navigator & { setAppBadge?: (count: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

/**
 * Pone sobre el icono de la app instalada cuántas conversaciones tiene la persona sin leer (como WhatsApp).
 * Es el mismo número de «No leídas» de la bandeja, y se mantiene al día con ella. Con la app cerrada lo actualiza
 * cada aviso que llega (ver `public/sw.js`). Donde el navegador no lo permite, no hace nada.
 */
export function useAppBadge() {
  const { data: counts } = useInboxCounts();
  const unread = counts?.unread;

  useEffect(() => {
    if (unread === undefined || typeof navigator === "undefined") return;
    const nav = navigator as BadgingNavigator;
    if (!nav.setAppBadge || !nav.clearAppBadge) return;
    void (unread > 0 ? nav.setAppBadge(unread) : nav.clearAppBadge()).catch(() => undefined);
  }, [unread]);

  // Al salir de la sesión el número de esa persona no debe quedarse en el icono.
  useEffect(
    () => () => {
      void (navigator as BadgingNavigator).clearAppBadge?.().catch(() => undefined);
    },
    [],
  );
}
