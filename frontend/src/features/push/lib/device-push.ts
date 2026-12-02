import { pushService, type PushSubscriptionInput } from "../api/push.service";
import { pushSupported } from "./platform";

/** Registra el service worker (idempotente). `null` si el navegador no soporta avisos. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Convierte la suscripción del navegador al cuerpo que espera el backend. */
export function toServerInput(subscription: PushSubscription): PushSubscriptionInput {
  const json = subscription.toJSON();
  const { p256dh, auth } = json.keys ?? {};
  if (!json.endpoint || !p256dh || !auth) throw new Error("El navegador devolvió una suscripción incompleta");
  return { endpoint: json.endpoint, keys: { p256dh, auth }, userAgent: navigator.userAgent.slice(0, 512) };
}

/**
 * Vincula este dispositivo con el usuario y la cuenta activos. El backend ignora los duplicados,
 * así que sirve igual para renovar, para cambiar de cuenta y para cuando otra persona inicia sesión
 * en el mismo equipo. Sin permiso concedido o sin suscripción no hace nada.
 */
export async function syncDeviceWithServer(): Promise<void> {
  if (!pushSupported() || Notification.permission !== "granted") return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await pushService.subscribe(toServerInput(subscription));
}

/**
 * Al cerrar sesión: el servidor deja de avisar a este dispositivo. La suscripción del navegador se conserva,
 * así que al volver a entrar (la misma u otra persona) `syncDeviceWithServer` la vuelve a vincular.
 */
export async function detachDeviceFromServer(): Promise<void> {
  const subscription = await currentSubscription();
  if (subscription) await pushService.unsubscribe(subscription.endpoint);
}
