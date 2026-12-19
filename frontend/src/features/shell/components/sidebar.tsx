"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { ChevronDown, ChevronLeft, ChevronRight, MoreHorizontal, Moon, Search, Sun } from "lucide-react";
import { Isotype, Logo } from "@/components/brand/brand";
import { Avatar } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { useSession } from "@/features/auth/store/session.store";
import { ROLE_LABEL } from "@/features/auth/types";
import { ChannelIcon } from "@/features/inbox/components/channel-icon";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { cambiarTema } from "../cambiar-tema";
import { marcarEntradaSinChat } from "../entrada";
import { colorDeCuenta } from "../color-de-cuenta";
import { usePantallaAncha } from "../hooks/use-pantalla-ancha";
import { useMenu } from "../hooks/use-menu";
import { PLATFORM_NAV, type NavItem } from "../navigation";
import { useVista } from "../store/vista.store";
import { PerfilMenu } from "./perfil-menu";
import { PlanPastilla } from "./plan-pastilla";
import { useEntrarACuenta } from "@/features/admin-tenants/components/entrar-a-cuenta";

/** Desde cuántas cuentas vinculadas aparece el selector para cambiar de cuenta. */
const MIN_CUENTAS_PARA_CAMBIAR = 2;

/** Globo blanco que sale a la derecha de un ícono cuando el menú está contraído (reemplaza el aviso gris del navegador). */
function Globo({ texto, activo, children }: { texto: string; activo: boolean; children: ReactElement }) {
  if (!activo) return children;
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side="right" sideOffset={14} className="z-50 animate-fade-in rounded-xl bg-white px-4 py-2.5 text-[13px] font-semibold text-neutral-900 shadow-pop">
          {texto}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

const NavLink = memo(function NavLink({ item, badge, compacto, fondoPropio = false }: { item: NavItem; badge?: number; compacto: boolean; /** Fuera de la barra deslizante (como Configuración, abajo): la franja roja va en el mismo botón. */ fondoPropio?: boolean }) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icon = item.icon;
  const cantidad = badge ? (badge > 99 ? "99+" : badge) : null;
  return (
    <Globo texto={item.label} activo={compacto}>
    <Link
      href={item.href}
      data-activo={active}
      // Zona del tour de bienvenida (C4): el nombre es la ruta sin la barra.
      data-tour={item.href.slice(1)}
      // En modo compacto el nombre va en el globo y en la etiqueta para lectores de pantalla.
      aria-label={compacto ? item.label : undefined}
      className={cn(
        "group relative flex h-10 items-center rounded-lg text-[13.5px] font-medium text-sidebar-foreground/80 transition hover:bg-white/5 hover:text-white",
        compacto ? "justify-center" : "gap-3 px-3",
        // Seleccionada: el texto va en blanco; la franja de color de marca la dibuja el indicador deslizante de la barra [Visual 2].
        active && (fondoPropio ? "bg-brand text-white hover:bg-brand" : "text-white hover:bg-transparent"),
      )}
    >
      <Icon className={cn("size-[19px] shrink-0", active ? "text-white" : "text-sidebar-foreground/60 group-hover:text-white")} />
      {compacto ? null : <span className="truncate">{item.label}</span>}
      {cantidad ? (
        <span
          className={cn(
            "min-w-5 rounded-[7px] px-1.5 text-center text-[11px] leading-5 font-semibold tabular",
            active ? "bg-white text-brand" : "bg-brand text-white",
            compacto ? "absolute -top-0.5 right-1 min-w-4 px-1 text-[11px] leading-4" : "ml-auto",
          )}
        >
          {cantidad}
        </span>
      ) : null}
    </Link>
    </Globo>
  );
});

/** Claro u oscuro: dos botones en una pastilla; el activo se pinta con las variantes `dark:` (sin esperar a que cargue el tema). */
function TemaSwitch({ compacto }: { compacto: boolean }) {
  const { setTheme } = useTheme();
  const boton = "grid place-items-center rounded-lg transition";
  const inactivo = "text-sidebar-foreground/60 hover:text-white";
  return (
    <div className={cn("rounded-xl bg-white/[0.06] p-1", compacto ? "mx-auto flex w-10 flex-col gap-1" : "grid grid-cols-2 gap-1")} role="group" aria-label="Tema de la pantalla">
      <button
        type="button"
        onClick={() => cambiarTema(setTheme, "light")}
        title="Tema claro"
        aria-label="Tema claro"
        className={cn(boton, "h-8", "bg-white text-neutral-900 shadow-sm dark:bg-transparent dark:text-sidebar-foreground/60 dark:shadow-none dark:hover:text-white")}
      >
        <Sun className="size-[17px]" />
      </button>
      <button
        type="button"
        onClick={() => cambiarTema(setTheme, "dark")}
        title="Tema oscuro"
        aria-label="Tema oscuro"
        className={cn(boton, "h-8", inactivo, "dark:bg-white dark:text-neutral-900 dark:shadow-sm dark:hover:text-neutral-900")}
      >
        <Moon className="size-[17px]" />
      </button>
    </div>
  );
}

export function Sidebar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const user = useSession((s) => s.user)!;
  const setActiveAccount = useSession((s) => s.setActiveAccount);
  const { account, role, grupos, badges } = useMenu();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const { entrar: entrarACuenta, dialogo: dialogoEntrar } = useEntrarACuenta();

  // Menú de solo íconos: en la Bandeja entra SIEMPRE contraído (da espacio a los filtros y a la lista), sin importar el «Modo compacto»; en el
  // resto, lo que la persona eligió (el «Modo compacto» sí cuenta ahí).
  const preferido = useVista((s) => s.menuCompacto);
  const setMenuCompacto = useVista((s) => s.setMenuCompacto);
  const enBandeja = pathname.startsWith("/bandeja");
  // En la Bandeja arranca contraído cada vez que se entra; el botón de abajo lo abre solo mientras la persona sigue ahí (no se guarda).
  const [expandidoAqui, setExpandidoAqui] = useState(false);
  const [vistoEnBandeja, setVistoEnBandeja] = useState(enBandeja);
  if (vistoEnBandeja !== enBandeja) {
    setVistoEnBandeja(enBandeja);
    setExpandidoAqui(false);
  }
  // Sin elección guardada, en tabletas (menos de 1024 px) el menú arranca contraído para dejar sitio al contenido.
  const ancha = usePantallaAncha();
  const compacto = enBandeja ? !expandidoAqui : (preferido ?? !ancha);

  const productName = account?.agency.branding?.productName ?? "Redzy";
  // Marca blanca: si la agencia puso su propio nombre, se muestra ese en lugar del logo de Redzilla.
  const marcaPropia = !!account?.agency.branding?.productName && account.agency.branding.productName !== "Redzy";
  // Cambiar de cuenta solo tiene sentido con dos o más vinculaciones: con una sola, el recuadro es solo informativo (sin flecha ni lista).
  const puedeCambiar = user.accounts.length >= MIN_CUENTAS_PARA_CAMBIAR;
  const contenidoCuenta = account ? (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: colorDeCuenta(account) }}>
        {account.name.slice(0, 1)}
      </span>
      {compacto ? null : (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold text-white">{account.name}</span>
            <span className="block truncate text-[11px] text-sidebar-foreground/60">{account.plan}</span>
          </span>
          {puedeCambiar ? <ChevronDown className="size-4 shrink-0 text-sidebar-foreground/50" /> : null}
        </>
      )}
    </>
  ) : null;
  const separador = <div className="mx-2 my-2.5 border-t border-white/[0.16]" role="separator" />;

  // [Visual 2] La franja de color se desliza hasta la sección activa (se mide el enlace activo y se mueve el indicador).
  const navRef = useRef<HTMLElement>(null);
  const indicadorRef = useRef<HTMLDivElement>(null);
  const yaMedido = useRef(false);
  const claveMenu = grupos.map((g) => g.items.map((i) => i.href).join(",")).join("|") + (user.isPlatformAdmin ? "|plataforma" : "");
  const medirIndicador = useCallback(() => {
    const nav = navRef.current;
    const indicador = indicadorRef.current;
    if (!nav || !indicador) return;
    const activo = nav.querySelector<HTMLElement>('[data-activo="true"]');
    if (!activo) {
      indicador.style.opacity = "0";
      return;
    }
    // La primera vez se coloca sin deslizar, para que no «viaje» desde arriba al cargar.
    if (!yaMedido.current) indicador.style.transition = "none";
    indicador.style.opacity = "1";
    indicador.style.height = `${activo.offsetHeight}px`;
    indicador.style.transform = `translateY(${activo.offsetTop}px)`;
    if (!yaMedido.current) {
      void indicador.offsetHeight;
      indicador.style.transition = "";
      yaMedido.current = true;
    }
  }, []);
  useLayoutEffect(() => {
    medirIndicador();
  }, [pathname, compacto, claveMenu, medirIndicador]);
  // Si cambia el alto de la pantalla (las filas se achican en pantallas bajas), la franja se vuelve a medir.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const observador = new ResizeObserver(() => medirIndicador());
    observador.observe(nav);
    return () => observador.disconnect();
  }, [medirIndicador]);

  return (
    <aside className={cn("hidden shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] md:flex md:rounded-br-[10px]", compacto ? "w-[68px]" : "w-[248px]")}>
      {/* Logo completo a la izquierda y, a su derecha, el botón de contraer (círculo blanco con flecha); contraído queda solo el isotipo con el botón debajo. */}
      <div className={cn("flex items-center", compacto ? "flex-col gap-3 py-3" : "h-16 justify-between gap-2 px-5")}>
        {compacto ? <Isotype variant="white" size={38} /> : marcaPropia ? <span className="truncate font-display text-lg font-extrabold tracking-tight text-white">{productName}</span> : <Logo variant="white" className="h-10" />}
        <button
          type="button"
          onClick={() => (enBandeja ? setExpandidoAqui(!expandidoAqui) : setMenuCompacto(!compacto))}
          aria-label={compacto ? "Expandir menú" : "Contraer menú"}
          title={compacto ? "Expandir menú" : "Contraer menú"}
          className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/70 bg-transparent text-white transition hover:border-brand hover:bg-brand active:border-brand active:bg-brand"
        >
          {compacto ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
        </button>
      </div>

      {account ? (
        <div className="px-3">
          {puedeCambiar ? (
            <DropdownMenu>
              <DropdownTrigger
                title={compacto ? account.name : undefined}
                aria-label={compacto ? `Cuenta: ${account.name}` : undefined}
                className={cn("flex w-full items-center rounded-xl text-left transition hover:bg-white/[0.05]", compacto ? "justify-center p-1.5" : "gap-3 px-2 py-1.5")}
              >
                {contenidoCuenta}
              </DropdownTrigger>
              <DropdownContent align="start" className="w-64">
                <DropdownLabel>Cuentas</DropdownLabel>
                {user.accounts.map((a) => {
                  const activa = a.id === account.id;
                  return (
                    <DropdownItem
                      key={a.id}
                      aria-current={activa ? "true" : undefined}
                      className={activa ? "bg-surface-2" : undefined}
                      onSelect={() => {
                        // G3 · Una cuenta a la que se entra por ser del equipo de Redzy pide el motivo (y lo anota) antes de pasar.
                        if (a.porOperador) {
                          entrarACuenta({ id: a.id, name: a.name });
                          return;
                        }
                        setActiveAccount(a.id);
                        qc.clear();
                        marcarEntradaSinChat();
                        router.push("/bandeja");
                      }}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-md text-xs font-bold text-white" style={{ background: colorDeCuenta(a) }}>
                        {a.name.slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{a.name}</span>
                        <span className="block truncate text-[11px] font-normal text-muted">{a.phone ? formatPhone(a.phone) : "Sin número conectado"}</span>
                      </span>
                      {/* Logo del canal conectado: a color en la cuenta activa y en gris en las demás. */}
                      {a.phone ? <ChannelIcon type="WHATSAPP" className={cn("!size-5 shrink-0", !activa && "opacity-60 grayscale")} /> : null}
                    </DropdownItem>
                  );
                })}
              </DropdownContent>
            </DropdownMenu>
          ) : (
            <div className={cn("flex w-full items-center rounded-xl text-left", compacto ? "justify-center p-1.5" : "gap-3 px-2 py-1.5")} title={compacto ? account.name : undefined}>
              {contenidoCuenta}
            </div>
          )}
        </div>
      ) : null}

      <button
        onClick={onOpenPalette}
        title={compacto ? "Buscar o ir a…" : undefined}
        aria-label={compacto ? "Buscar o ir a" : undefined}
        className={cn(
          "mx-3 mt-3 flex h-9 items-center rounded-lg bg-white/[0.04] text-[13px] text-sidebar-foreground/60 transition hover:bg-white/[0.07]",
          compacto ? "justify-center" : "gap-2 px-3",
        )}
      >
        <Search className="size-4" />
        {compacto ? null : (
          <>
            Buscar o ir a…
          </>
        )}
      </button>

      <nav ref={navRef} className="scroll-thin relative mt-3 flex-1 space-y-0.5 overflow-y-auto px-3">
        {/* [Visual 2] franja de color de marca que se desliza entre secciones. */}
        <div ref={indicadorRef} aria-hidden className="pointer-events-none absolute inset-x-3 top-0 z-0 rounded-lg bg-brand opacity-0 transition-[transform,height,opacity] duration-300 ease-out" />
        {/* Bloques separados por una línea, sin títulos. */}
        {account
          ? grupos.map((g, k) => (
              <div key={g.id} className="space-y-0.5">
                {k > 0 ? separador : null}
                {g.items.map((item) => (
                  <NavLink key={item.href} item={item} compacto={compacto} badge={item.badge ? badges[item.badge] : undefined} />
                ))}
              </div>
            ))
          : null}
        {user.isPlatformAdmin ? (
          <div className="space-y-0.5">
            {separador}
            {PLATFORM_NAV.map((item) => (
              <NavLink key={item.href} item={item} compacto={compacto} />
            ))}
          </div>
        ) : null}
        {/* El tema va al final de los bloques, después de Consumo IA. */}
        {separador}
        <TemaSwitch compacto={compacto} />
      </nav>

      <div className="space-y-0.5 border-t border-white/10 p-3">
        {/* Semáforo del plan, justo encima del perfil. */}
        <PlanPastilla compacto={compacto} className="mb-1" />

        {/* Perfil: nombre y nivel de acceso; todo el recuadro abre el menú (Perfil, Suscripción, Soporte, Cerrar sesión). */}
        <PerfilMenu
          align="start"
          aria-label="Menú de mi perfil"
          triggerClassName={cn("flex w-full items-center rounded-xl py-2 text-left transition hover:bg-white/5", compacto ? "justify-center" : "gap-2.5 px-2")}
        >
          <Avatar name={user.name} src={user.avatarUrl} size={32} />
          {compacto ? null : (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-white">{user.name}</span>
                <span className="block truncate text-[11px] text-sidebar-foreground/60">{user.isPlatformAdmin ? "Administrador" : role ? ROLE_LABEL[role] : ""}</span>
              </span>
              <MoreHorizontal className="size-5 shrink-0 text-sidebar-foreground/50" aria-hidden />
            </>
          )}
        </PerfilMenu>
      </div>
      {dialogoEntrar}
    </aside>
  );
}
