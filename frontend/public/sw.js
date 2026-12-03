/*
 * Service worker de la PWA de Redzy. Por ahora solo recibe avisos push (MB-4).
 * No guarda nada en caché ni intercepta peticiones: la cola sin conexión es MB-5.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const FALLBACK_URL = "/inicio";

/** Solo rutas de esta misma app: un aviso nunca puede mandar a otro sitio. */
function safeUrl(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return FALLBACK_URL;
  return value;
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Aviso sin formato: igual se muestra uno genérico (iOS exige mostrar siempre algo).
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Redzy";
  // Número sobre el icono de la app instalada: conversaciones sin leer de esta persona (0 lo quita). Si no se puede, se ignora.
  const badge = Number.isInteger(data.badge) && data.badge >= 0 ? data.badge : null;
  const updateBadge = async () => {
    if (badge === null || !self.navigator || !("setAppBadge" in self.navigator)) return;
    try {
      if (badge === 0) await self.navigator.clearAppBadge();
      else await self.navigator.setAppBadge(badge);
    } catch {
      // Sin permiso o sin soporte: el aviso se muestra igual.
    }
  };
  event.waitUntil(
    Promise.all([
      updateBadge(),
      self.registration.showNotification(title, {
        body: typeof data.body === "string" ? data.body : "",
        // Los avisos con la misma etiqueta se reemplazan en vez de apilarse.
        tag: typeof data.tag === "string" ? data.tag : undefined,
        // Los mensajes que se suman a un aviso ya mostrado lo actualizan sin sonar.
        silent: data.silent === true,
        icon: "/brand/icon-192.png",
        // conversationId permite cerrar los avisos de una conversación cuando la persona la abre.
        data: { url: safeUrl(data.url), conversationId: typeof data.conversationId === "string" ? data.conversationId : null },
      }),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(safeUrl(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        try {
          await client.focus();
          if ("navigate" in client) await client.navigate(target);
          return;
        } catch {
          // La ventana ya no responde: se abre una nueva.
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
