"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { pushService } from "../api/push.service";
import { currentSubscription, registerServiceWorker, toServerInput } from "../lib/device-push";
import { isIOS, isStandalone, pushSupported, urlBase64ToUint8Array } from "../lib/platform";

export type PushStatus =
  | "loading"
  /** El navegador no sabe de avisos push. */
  | "unsupported"
  /** iPhone o iPad en el navegador: allí los avisos solo funcionan con la app instalada. */
  | "needs-install"
  /** El servidor no tiene claves VAPID configuradas. */
  | "server-off"
  /** La persona los bloqueó en el navegador; solo ella puede desbloquearlos. */
  | "blocked"
  | "off"
  | "on";

/** Lee el estado real del dispositivo y del servidor. No toca React: devuelve el estado que corresponde. */
async function detectStatus(): Promise<PushStatus> {
  if (isIOS() && !isStandalone()) return "needs-install";
  if (!pushSupported()) return "unsupported";
  try {
    const { enabled } = await pushService.publicKey();
    if (!enabled) return "server-off";
    if (Notification.permission === "denied") return "blocked";
    await registerServiceWorker();
    const subscription = await currentSubscription();
    return subscription && Notification.permission === "granted" ? "on" : "off";
  } catch {
    return "unsupported";
  }
}

/** Estado de los avisos push de este dispositivo y las acciones para activarlos o apagarlos. */
export function usePushNotifications() {
  const accountId = useSession((s) => s.activeAccountId);
  const [status, setStatus] = useState<PushStatus>("loading");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (accountId) setStatus(await detectStatus());
  }, [accountId]);

  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    void detectStatus().then((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  /** Debe llamarse desde un toque o clic: iOS y Safari solo piden el permiso tras una acción de la persona. */
  const enable = useCallback(async () => {
    setBusy(true);
    try {
      // Primero el permiso, sin esperar nada antes: así se conserva el gesto de la persona.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "off");
        return;
      }
      const { enabled, publicKey } = await pushService.publicKey();
      if (!enabled || !publicKey) return setStatus("server-off");
      await registerServiceWorker();
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
      await pushService.subscribe(toServerInput(subscription));
      setStatus("on");
      toast.success("Avisos activados en este dispositivo");
    } catch (e) {
      toast.error("No pudimos activar los avisos. Intenta de nuevo.");
      console.error("Activar avisos push", e);
      await refresh();
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        await pushService.unsubscribe(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setStatus("off");
      toast.success("Avisos apagados en este dispositivo");
    } catch (e) {
      toast.error("No pudimos apagar los avisos. Intenta de nuevo.");
      console.error("Apagar avisos push", e);
      await refresh();
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  return { status, busy, enable, disable };
}
