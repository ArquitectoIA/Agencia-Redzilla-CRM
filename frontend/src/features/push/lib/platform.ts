/** Utilidades puras del navegador para la PWA. Solo se llaman desde efectos o manejadores (nunca al renderizar). */

/** La clave pública VAPID llega en base64url; el navegador la pide como bytes. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS se presenta como Mac, pero con pantalla táctil.
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

/** ¿Es un celular o una tableta (Android, iPhone, iPad)? En un computador no se ofrece instalar la app. */
export function isMobileDevice(): boolean {
  return isIOS() || /Android|Mobi|Tablet/i.test(navigator.userAgent);
}

/** ¿La app corre ya instalada (ventana propia o pantalla de inicio)? */
export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
