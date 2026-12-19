"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/features/auth/store/session.store";
import { Isotype } from "@/components/brand/brand";
import { cn } from "@/lib/utils";
import { useMenu } from "../hooks/use-menu";
import { GRUPO_PLATAFORMA, type GrupoMenu, type NavItem } from "../navigation";
import { UserMenu } from "./user-menu";
import { BotonAyuda, IconoDeAyuda, VERDE_DE_AYUDA } from "./boton-ayuda";
import { useRedzy } from "@/features/redzy";
import Image from "next/image";

/** ¿La ruta es una conversación abierta (`/bandeja/<id>`)? */
export const estaEnUnChat = (pathname: string) => /^\/bandeja\/[^/]+/.test(pathname);

const etiqueta = "text-[10.5px] font-medium";
const celda = "relative flex h-16 flex-col items-center justify-center gap-0.5";

/**
 * Barra de abajo del celular (PWA): fija, pegada al borde inferior, recta y con las esquinas de arriba apenas redondeadas.
 * En el centro va siempre la Bandeja, en un círculo del color de la marca; a la izquierda, Perfil y Resumen; a la derecha,
 * Contactos y Ayuda, resaltada. Todo lo demás (Difusiones, Embudo…) está dentro de Perfil.
 */
export function MobileNav() {
  const pathname = usePathname();
  const user = useSession((s) => s.user);
  const { grupos: visibles, ajustes, badges, role } = useMenu();
  // Redzy ocupa el puesto de Resumen (D1). El observador no puede pedirle tareas: conserva Resumen en la barra.
  const conRedzy = role !== "VIEWER";
  const redzyAbierto = useRedzy((s) => s.abierto);
  const abrirRedzy = useRedzy((s) => s.abrir);
  // Con el menú de Perfil abierto, Perfil queda activo (isotipo rojo y nombre en negrita) y las demás opciones se desactivan.
  const [perfilAbierto, setPerfilAbierto] = useState(false);

  const { resumen, bandeja, contactos, grupos } = useMemo(() => {
    const todos = visibles.flatMap((g) => g.items);
    const buscar = (href: string) => todos.find((i) => i.href === href);
    const resumen = buscar("/inicio");
    const bandeja = buscar("/bandeja");
    const contactos = buscar("/contactos");
    // Con Redzy en la barra, Resumen se abre desde «Perfil» (queda en sus grupos).
    const enBarra = new Set([conRedzy ? undefined : resumen, bandeja, contactos].filter(Boolean).map((i) => (i as NavItem).href));
    // Lo que no cabe en la barra (Difusiones, Embudo, Seguimientos, Flujos, Agente IA, Informes…) y Configuración, dentro del menú de Perfil.
    const grupos: GrupoMenu[] = visibles.map((g) => ({ ...g, items: g.items.filter((i) => !enBarra.has(i.href)) })).filter((g) => g.items.length > 0);
    // Solo el equipo de la plataforma ve Empresas, Consumo IA e IA de la plataforma.
    if (user?.isPlatformAdmin) grupos.push(GRUPO_PLATAFORMA);
    if (ajustes) grupos.push({ id: "ajustes", titulo: "Configuración", items: [ajustes] });
    return { resumen, bandeja, contactos, grupos };
  }, [visibles, ajustes, user?.isPlatformAdmin, conRedzy]);

  // Dentro de una conversación la barra inferior le quita espacio a la escritura; se vuelve con «Volver».
  if (estaEnUnChat(pathname)) return null;

  const enlace = (item: NavItem | undefined) => {
    if (!item) return <span />;
    const activo = !perfilAbierto && (pathname === item.href || pathname.startsWith(`${item.href}/`));
    const Icon = item.icon;
    const cantidad = item.badge ? badges[item.badge] : 0;
    return (
      <Link key={item.href} href={item.href} data-tour={item.href.slice(1)} aria-current={activo ? "page" : undefined} className={cn(celda, "transition-colors", activo ? "text-foreground" : "text-muted")}>
        <span className="relative">
          <Icon className={cn("size-[22px]", activo && "text-brand")} />
          {cantidad ? <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-[6px] bg-brand px-1 text-center text-[11px] leading-4 font-semibold text-white">{cantidad > 99 ? "99+" : cantidad}</span> : null}
        </span>
        <span className={cn(etiqueta, activo && "font-bold")}>{item.label}</span>
      </Link>
    );
  };

  const BandejaIcon = bandeja?.icon;
  const enBandeja = !perfilAbierto && pathname.startsWith("/bandeja");
  const sinResponder = bandeja?.badge ? badges[bandeja.badge] : 0;

  return (
    <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-12px_rgba(0,0,0,0.35)] md:hidden">
      <div className="grid grid-cols-5 items-center">
        {/* Perfil: abre las demás secciones y el menú de la persona (estado, avisos, tema, cerrar sesión). */}
        {user ? (
          <UserMenu align="start" aria-label="Perfil y más secciones" dataTour="pipeline" grupos={grupos} onOpenChange={setPerfilAbierto} triggerClassName={cn(celda, "transition-colors", perfilAbierto ? "text-foreground" : "text-muted")}>
            {/* El isotipo de Redzilla en el gris de los demás íconos del menú. */}
            {perfilAbierto ? (
              <Isotype variant="red" size={26} />
            ) : (
              <>
                {/* En tema claro el isotipo va negro y en oscuro blanco, siempre con la opacidad de los demás íconos inactivos. */}
                <Isotype variant="black" size={26} className="opacity-55 dark:hidden" />
                <Isotype variant="white" size={26} className="hidden opacity-55 dark:block" />
              </>
            )}
            <span className={cn(etiqueta, perfilAbierto && "font-bold")}>Perfil</span>
          </UserMenu>
        ) : (
          <span />
        )}
        {conRedzy ? (
          <button type="button" onClick={abrirRedzy} aria-label="Redzy, tu asistente" aria-haspopup="dialog" aria-expanded={redzyAbierto} data-testid="redzy-en-barra" data-tour="redzy" className={cn(celda, "cursor-pointer transition-colors", redzyAbierto ? "text-foreground" : "text-muted")}>
            <Image src="/redzy/saluda.webp" alt="" width={32} height={32} className="size-8 object-contain" />
            <span className={cn(etiqueta, redzyAbierto && "font-bold")}>Redzy</span>
          </button>
        ) : (
          enlace(resumen)
        )}

        {/* Bandeja: siempre al centro, la acción principal. */}
        {bandeja && BandejaIcon ? (
          <Link href={bandeja.href} aria-label={bandeja.label} aria-current={enBandeja ? "page" : undefined} className="relative flex h-16 items-center justify-center">
            <span
              data-tour="bandeja"
              className={cn(
                "relative -mt-5 grid size-[60px] place-items-center rounded-full bg-brand text-white ring-[5px] ring-surface transition-transform active:scale-95",
                "shadow-[0_8px_16px_-6px_var(--brand)]",
                enBandeja && "scale-105",
              )}
            >
              <BandejaIcon className="size-7" />
              {sinResponder ? <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-foreground px-1 text-center text-[11px] leading-5 font-semibold text-background ring-2 ring-surface">{sinResponder > 99 ? "99+" : sinResponder}</span> : null}
            </span>
          </Link>
        ) : (
          <span />
        )}

        {enlace(contactos)}
        <BotonAyuda data-tour="ayuda" className={cn(celda, "text-foreground")}>
          <span className={cn("grid h-7 w-12 place-items-center rounded-full", VERDE_DE_AYUDA)}>
            <IconoDeAyuda className="size-[18px]" />
          </span>
          <span className={cn(etiqueta, "font-bold")}>Ayuda</span>
        </BotonAyuda>
      </div>
    </nav>
  );
}
