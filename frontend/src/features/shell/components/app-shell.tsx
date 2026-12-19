"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { refreshSession } from "@/lib/api/client";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { Isotype } from "@/components/brand/brand";
import { Sidebar } from "./sidebar";
import { cn } from "@/lib/utils";
import { MobileNav, estaEnUnChat } from "./mobile-nav";
import { RealtimeBridge } from "./realtime-bridge";
import { AvisoDeLlamada } from "@/features/calls";
import { VistaSync } from "./vista-sync";
import { CommandPalette } from "./command-palette";
import { BarraSuperior } from "./barra-superior";
import { EncabezadoMovil } from "./contador-de-prueba";
import { AvisoDePrueba } from "./aviso-de-prueba";
import { useEstadoDelPlan } from "../hooks/use-estado-del-plan";
import { ENTRADA_ESCALA_KEY } from "../entrada";
import { PushBootstrap } from "@/features/push";
import { PantallaBloqueada } from "./pantalla-bloqueada";
import { BienvenidaDePrimerIngreso } from "@/features/bienvenida/components/ventana-de-bienvenida";
import { useBienvenidaPendiente } from "@/features/bienvenida/hooks/use-bienvenida-pendiente";
import { PanelRedzy } from "@/features/redzy";
import { TourRedzy } from "@/features/bienvenida/components/tour-redzy";

/** Aplica el color de la marca blanca de la cuenta activa (cambia color y logo, nunca la estructura). */
function BrandingStyle() {
  const account = useActiveAccount();
  const color = account?.branding?.primaryColor ?? account?.agency.branding?.primaryColor;
  useEffect(() => {
    if (color) document.documentElement.style.setProperty("--brand", color);
    else document.documentElement.style.removeProperty("--brand");
  }, [color]);
  return null;
}

export function AppShell({ children }: { children: ReactNode }) {
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);
  const cuentaActiva = useActiveAccount();
  const router = useRouter();
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Justo después de iniciar sesión, la pantalla aparece al 50 % de opacidad y llega al 100 % (la marca la deja el formulario de acceso).
  const [entrada] = useState(() => {
    try {
      return typeof window !== "undefined" && window.sessionStorage.getItem(ENTRADA_ESCALA_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (entrada) window.sessionStorage.removeItem(ENTRADA_ESCALA_KEY);
  }, [entrada]);
  // Cuenta bloqueada por falta de pago (A4): en cualquier ruta solo se ve la pantalla de bloqueo (pagar, desconectar, asistencia).
  const { bloqueada } = useEstadoDelPlan();
  // La ayuda sigue abierta con la cuenta bloqueada (A4): quien no puede pagar todavía necesita poder pedir ayuda.
  const bloqueoVisible = bloqueada && !pathname.startsWith("/ayuda");
  // Bienvenida (C1): primer ingreso de cada persona. Sale antes que el aviso de instalar la app, que espera a que la persona la haya visto (también en Suscripción).
  const bienvenidaPendiente = useBienvenidaPendiente(bloqueada, pathname);
  // Si la bienvenida aún no estaba vista al entrar, este es el primer ingreso: las franjas esperan al siguiente.
  const [vistaAlEntrar, setVistaAlEntrar] = useState<boolean | null>(null);
  if (user && vistaAlEntrar === null) setVistaAlEntrar(Boolean(user.bienvenidaVista));

  // Sin red al abrir la app la sesión no se pierde: se queda cargando y se reintenta al volver la señal o la pestaña.
  useEffect(() => {
    if (status !== "loading") return;
    const reintentar = () => void refreshSession();
    const cada = setInterval(reintentar, 8_000);
    window.addEventListener("online", reintentar);
    document.addEventListener("visibilitychange", reintentar);
    return () => {
      clearInterval(cada);
      window.removeEventListener("online", reintentar);
      document.removeEventListener("visibilitychange", reintentar);
    };
  }, [status]);

  useEffect(() => {
    if (status === "loading") void refreshSession();
    if (status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (status !== "authenticated" || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <Isotype size={64} className="animate-pulse" />
        <Loader2 className="size-5 animate-spin text-muted" />
      </div>
    );
  }

  return (
    <div className={cn("flex h-dvh overflow-hidden", entrada && "entrada-opacidad")}>
      <BrandingStyle />
      {bloqueada ? null : (
        <>
          <RealtimeBridge />
          <AvisoDeLlamada />
          <VistaSync />
        </>
      )}
      <Sidebar onOpenPalette={() => setPaletteOpen(true)} />
      {/* El menú lateral y la barra de arriba forman un marco oscuro; el contenido se asoma con la esquina de arriba a la izquierda curva. */}
      <div className="flex min-w-0 flex-1 flex-col md:bg-sidebar">
        <BarraSuperior />
        {bloqueada || estaEnUnChat(pathname) ? null : <EncabezadoMovil />}
        <main className={cn("relative flex min-w-0 flex-1 flex-col overflow-y-auto bg-background md:rounded-tl-[28px] md:pb-0", estaEnUnChat(pathname) ? "pb-0" : "pb-16")}>{bloqueoVisible ? <PantallaBloqueada /> : (
            <>
              {/* U5: la franja de instalar/avisos va arriba del contenido, no sale en el primer ingreso y en celular se esconde dentro de un chat (la caja de escribir necesita el alto). El registro del dispositivo corre siempre. */}
              {bloqueada ? null : <PushBootstrap mostrarAviso={Boolean(vistaAlEntrar)} enChat={estaEnUnChat(pathname)} />}
              {estaEnUnChat(pathname) ? null : <AvisoDePrueba />}
              {children}
            </>
          )}
        </main>
      </div>
      <MobileNav />
      <BienvenidaDePrimerIngreso open={bienvenidaPendiente} />
      {bloqueada ? null : <TourRedzy />}
      {bloqueada ? null : <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />}
      {bloqueada || cuentaActiva?.role === "VIEWER" ? null : <PanelRedzy />}
    </div>
  );
}
