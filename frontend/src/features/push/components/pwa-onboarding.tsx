"use client";

import { useEffect, useState } from "react";
import { BellRing, EllipsisVertical, Share, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { useSession } from "@/features/auth/store/session.store";
import { useAppBadge } from "../hooks/use-app-badge";
import { usePushNotifications } from "../hooks/use-push-notifications";
import { registerServiceWorker, syncDeviceWithServer } from "../lib/device-push";
import { isIOS, isMobileDevice, isStandalone } from "../lib/platform";

const INSTALL_SEEN = "redzy.pwa.install-guide-seen";
const PUSH_SEEN = "redzy.pwa.push-prompt-seen";

/** Si el almacenamiento no está disponible se da por visto: preferimos no insistir en cada carga. */
function wasSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return true;
  }
}
function markSeen(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* almacenamiento no disponible */
  }
}

/** Evento de Chrome y Edge que permite instalar con un botón propio. No existe en Safari ni Firefox. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-sm">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

function InstallSteps({ ios, canPrompt }: { ios: boolean; canPrompt: boolean }) {
  if (ios) {
    return (
      <ol className="space-y-3">
        <Step n={1}>
          Toca el botón <Share className="mx-0.5 inline size-4 align-text-bottom" aria-label="Compartir" /> <strong>Compartir</strong> de Safari.
        </Step>
        <Step n={2}>
          Elige <strong>«Agregar a inicio»</strong> <SquarePlus className="mx-0.5 inline size-4 align-text-bottom" aria-hidden />.
        </Step>
        <Step n={3}>Abre Redzy desde el icono nuevo. Ahí podrás activar los avisos.</Step>
      </ol>
    );
  }
  if (canPrompt) return <p className="text-sm">Instálala para abrir Redzy en su propia ventana y recibir avisos aunque el navegador esté cerrado.</p>;
  return (
    <ol className="space-y-3">
      <Step n={1}>
        Abre el menú del navegador <EllipsisVertical className="mx-0.5 inline size-4 align-text-bottom" aria-label="Menú" />.
      </Step>
      <Step n={2}>
        Elige <strong>«Instalar aplicación»</strong> o <strong>«Agregar a la pantalla de inicio»</strong>.
      </Step>
    </ol>
  );
}

/**
 * Primer ingreso: enseña a instalar la PWA y, ya instalada, ofrece activar los avisos.
 * Cada paso se muestra una sola vez; los avisos también se pueden activar siempre desde Ajustes.
 */
function PwaOnboarding() {
  const { status, busy, enable } = usePushNotifications();
  // Este componente solo se monta con la sesión abierta (siempre en el navegador), así que leer `window` aquí es seguro.
  const browser = typeof window !== "undefined";
  const [ios] = useState(() => browser && isIOS());
  const [installOpen, setInstallOpen] = useState(() => browser && isMobileDevice() && !isStandalone() && !wasSeen(INSTALL_SEEN)); // la guía de instalar solo sale en el celular
  const [pushDismissed, setPushDismissed] = useState(() => !browser || wasSeen(PUSH_SEEN));
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  // Primero la guía de instalación; después, si el navegador admite avisos y aún no están activos, se ofrecen (una vez cada una).
  // En iPhone fuera de la app instalada el estado es «needs-install», así que allí no se ofrece hasta instalarla.
  const step = installOpen ? "install" : status === "off" && !pushDismissed ? "push" : null;

  function close() {
    if (step === "install") {
      markSeen(INSTALL_SEEN);
      setInstallOpen(false);
    } else {
      markSeen(PUSH_SEEN);
      setPushDismissed(true);
    }
  }

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
    close();
  }

  async function activate() {
    await enable();
    close();
  }

  if (step === "install") {
    return (
      <Dialog
        open
        onOpenChange={(open) => !open && close()}
        title="Instala Redzy en tu dispositivo"
        description="Se abre como una app más y es la forma de recibir avisos en el celular."
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Ahora no
            </Button>
            {installEvent && !ios ? (
              <Button variant="primary" onClick={() => void install()}>
                Instalar Redzy
              </Button>
            ) : (
              <Button variant="primary" onClick={close}>
                Entendido
              </Button>
            )}
          </>
        }
      >
        <InstallSteps ios={ios} canPrompt={Boolean(installEvent)} />
      </Dialog>
    );
  }

  if (step === "push") {
    return (
      <Dialog
        open
        onOpenChange={(open) => !open && close()}
        title="Activa los avisos"
        description="Te avisamos de lo que elijas (mensajes, asignaciones, respuestas vencidas...), aunque Redzy esté cerrado."
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Ahora no
            </Button>
            <Button variant="primary" loading={busy} onClick={() => void activate()}>
              <BellRing /> Activar avisos
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Puedes cambiarlo cuando quieras desde el menú de tu usuario, en «Avisos en este dispositivo».</p>
      </Dialog>
    );
  }
  return null;
}

/** Se monta una vez dentro de la sesión: registra el service worker, vincula el dispositivo y muestra la guía. */
export function PushBootstrap() {
  const accountId = useSession((s) => s.activeAccountId);

  useEffect(() => {
    if (!accountId) return;
    registerServiceWorker()
      .then(syncDeviceWithServer)
      .catch(() => undefined); // los avisos son un extra: si fallan, la app sigue igual
  }, [accountId]);
  useAppBadge();

  return <PwaOnboarding />;
}
