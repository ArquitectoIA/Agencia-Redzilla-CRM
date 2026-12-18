"use client";

import { useEffect, useState } from "react";
import { BellRing, ChevronDown, EllipsisVertical, Share, Smartphone, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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

function InstallSteps({ ios }: { ios: boolean }) {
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

const FRANJA = "shrink-0 border-b border-brand/30 bg-brand/10 px-4 py-2 text-[13px] text-foreground md:px-8";

/**
 * U5 · Franja (no ventana) que enseña a instalar la PWA y, ya instalada, ofrece activar los avisos. Vive dentro de la columna
 * de la app, así que no tapa la barra de abajo ni la de escribir. El marco de la app la monta solo después del primer ingreso
 * (el de la bienvenida). Cada paso se muestra una sola vez; los avisos también se pueden activar siempre desde Ajustes.
 */
function PwaOnboarding({ mostrar, enChat }: { mostrar: boolean; enChat: boolean }) {
  const { status, busy, enable } = usePushNotifications();
  // Este componente solo se monta con la sesión abierta (siempre en el navegador), así que leer `window` aquí es seguro.
  const browser = typeof window !== "undefined";
  const [ios] = useState(() => browser && isIOS());
  const [installOpen, setInstallOpen] = useState(() => browser && isMobileDevice() && !isStandalone() && !wasSeen(INSTALL_SEEN)); // la guía de instalar solo sale en el celular
  const [pushDismissed, setPushDismissed] = useState(() => !browser || wasSeen(PUSH_SEEN));
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [pasosAbiertos, setPasosAbiertos] = useState(false);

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
      setPasosAbiertos(false);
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

  if (!step || !mostrar) return null;
  // Dentro de un chat a pantalla completa (menos de 1024 px) la caja de escribir necesita todo el alto: la franja se esconde y vuelve al salir.
  const franja = cn(FRANJA, enChat && "max-lg:hidden");

  const botonCerrar = (
    <button type="button" onClick={close} aria-label="Cerrar aviso" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-foreground/5 md:size-9">
      <X className="size-4" aria-hidden />
    </button>
  );

  if (step === "install") {
    const puedeInstalar = Boolean(installEvent) && !ios;
    return (
      <section aria-label="Instalar Redzy" data-testid="aviso-instalar" className={franja}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Smartphone className="size-4 shrink-0 text-brand" aria-hidden />
          <p className="min-w-0 flex-1 basis-48">
            <strong>Instala Redzy</strong> en tu dispositivo: se abre como una app más y es la forma de recibir avisos en el celular.
          </p>
          {puedeInstalar ? (
            <Button variant="primary" className="min-h-11 md:min-h-9" onClick={() => void install()}>
              Instalar Redzy
            </Button>
          ) : (
            <Button variant="primary" className="min-h-11 md:min-h-9" aria-expanded={pasosAbiertos} aria-controls="pasos-instalar" onClick={() => setPasosAbiertos((v) => !v)}>
              Cómo instalar <ChevronDown className={cn("transition-transform", pasosAbiertos && "rotate-180")} aria-hidden />
            </Button>
          )}
          {botonCerrar}
        </div>
        {pasosAbiertos && !puedeInstalar ? (
          <div id="pasos-instalar" className="mt-2 max-h-[50dvh] overflow-y-auto pb-2 pl-7">
            <InstallSteps ios={ios} />
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-label="Activar avisos" data-testid="aviso-notificaciones" className={franja}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BellRing className="size-4 shrink-0 text-brand" aria-hidden />
        <p className="min-w-0 flex-1 basis-48">
          <strong>Activa los avisos</strong> de mensajes, asignaciones y respuestas vencidas, aunque Redzy esté cerrado. Los cambias cuando quieras en «Avisos en este dispositivo».
        </p>
        <Button variant="primary" className="min-h-11 md:min-h-9" loading={busy} onClick={() => void activate()}>
          <BellRing /> Activar avisos
        </Button>
        {botonCerrar}
      </div>
    </section>
  );
}

/** Se monta una vez dentro de la sesión: registra el service worker, vincula el dispositivo y muestra la franja. */
/** `mostrarAviso` apaga solo la franja (primer ingreso); el registro del dispositivo y la insignia siguen siempre. `enChat` la esconde en celular dentro de un chat. */
export function PushBootstrap({ mostrarAviso = true, enChat = false }: { mostrarAviso?: boolean; enChat?: boolean }) {
  const accountId = useSession((s) => s.activeAccountId);

  useEffect(() => {
    if (!accountId) return;
    registerServiceWorker()
      .then(syncDeviceWithServer)
      .catch(() => undefined); // los avisos son un extra: si fallan, la app sigue igual
  }, [accountId]);
  useAppBadge();

  return <PwaOnboarding mostrar={mostrarAviso} enChat={enChat} />;
}
