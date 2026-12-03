import { api } from "@/lib/api/client";

export interface PushPublicKey {
  /** false = el servidor no tiene claves VAPID: los avisos están apagados. */
  enabled: boolean;
  publicKey: string | null;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}

export interface PushMembersStatus {
  enabled: boolean;
  members: { userId: string; devices: number; lastSuccessAt: string | null }[];
}

export interface PreferenceItem {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  value: string;
  default: string;
}

/** Varias piezas de la pantalla piden la clave a la vez: mientras una llamada sigue en curso, todas comparten su respuesta. */
let pendingPublicKey: Promise<PushPublicKey> | null = null;

export const pushService = {
  publicKey: () =>
    (pendingPublicKey ??= api.get<PushPublicKey>("/push/public-key").finally(() => {
      pendingPublicKey = null;
    })),
  members: () => api.get<PushMembersStatus>("/push/members"),
  preferences: () => api.get<{ items: PreferenceItem[] }>("/push/preferences"),
  setPreference: (key: string, value: string) => api.put<PreferenceItem>("/push/preferences", { key, value }),
  subscribe: (body: PushSubscriptionInput) => api.post<{ id: string }>("/push/subscriptions", body),
  unsubscribe: (endpoint: string) => api.delete<void>("/push/subscriptions", { body: { endpoint } }),
};
