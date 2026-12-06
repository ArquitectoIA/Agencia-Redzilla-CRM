"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { Isotype } from "@/components/brand/brand";
import { Avatar, Kbd } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { ROLE_LABEL } from "@/features/auth/types";
import { useBroadcastsAccess } from "@/features/broadcasts";
import { useInboxCounts } from "@/features/inbox/hooks/use-inbox";
import { useTaskCounts } from "@/features/tasks";
import { PRESENCE_COLOR, PRESENCE_LABEL } from "@/features/team";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { PLATFORM_NAV, PRIMARY_NAV, SECONDARY_NAV, entradasVisibles, type NavItem } from "../navigation";
import { useVista } from "../store/vista.store";
import { estaEnUnChat } from "./mobile-nav";
import { UserMenu } from "./user-menu";

function NavLink({ item, badge, compacto }: { item: NavItem; badge?: number; compacto: boolean }) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icon = item.icon;
  const cantidad = badge ? (badge > 99 ? "99+" : badge) : null;
  return (
    <Link
      href={item.href}
      // En modo compacto el nombre va en el tooltip y en la etiqueta para lectores de pantalla.
      title={compacto ? item.label : undefined}
      aria-label={compacto ? item.label : undefined}
      className={cn(
        "group relative flex h-9 items-center rounded-lg text-[13.5px] font-medium text-sidebar-foreground/80 transition hover:bg-white/5 hover:text-white",
        compacto ? "justify-center" : "gap-3 px-3",
        active && "bg-white/[0.08] text-sidebar-active",
      )}
    >
      {active ? <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-brand" /> : null}
      <Icon className={cn("size-[18px] shrink-0", active ? "text-brand" : "text-sidebar-foreground/60 group-hover:text-white")} />
      {compacto ? null : <span className="truncate">{item.label}</span>}
      {cantidad ? (
        <span
          className={cn(
            "min-w-5 rounded-full bg-brand px-1.5 text-center text-[11px] leading-5 font-semibold text-white tabular",
            compacto ? "absolute -top-0.5 right-1 min-w-4 px-1 text-[10px] leading-4" : "ml-auto",
          )}
        >
          {cantidad}
        </span>
      ) : null}
    </Link>
  );
}

export function Sidebar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const user = useSession((s) => s.user)!;
  const setActiveAccount = useSession((s) => s.setActiveAccount);
  const account = useActiveAccount();
  const role = account?.role;
  const { data: counts } = useInboxCounts();
  const { data: taskCounts } = useTaskCounts();
  const difusiones = useBroadcastsAccess().canSend;
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();

  // Menú de solo íconos: lo que la persona eligió. Si no ha elegido, se contrae solo en la Bandeja cuando el chat
  // necesita el espacio: en pantallas que no tienen sitio para la ficha en columna, o con la ficha abierta en pantallas
  // que no son amplias.
  const preferido = useVista((s) => s.menuCompacto);
  const setMenuCompacto = useVista((s) => s.setMenuCompacto);
  const fichaPreferida = useVista((s) => s.ficha);
  const hayColumna = useMediaQuery(ANCHO.columna);
  const esAmplio = useMediaQuery(ANCHO.amplio);
  const fichaAbierta = estaEnUnChat(pathname) && hayColumna && (fichaPreferida ?? false);
  const compacto = preferido ?? (pathname.startsWith("/bandeja") && (!hayColumna || (fichaAbierta && !esAmplio)));

  const badges = { inbox: counts ? (role === "ADVISOR" ? counts.mine : counts.unanswered) : 0, tasks: taskCounts?.overdue ?? 0 };
  const secondary = entradasVisibles(SECONDARY_NAV, role, { difusiones });
  const productName = account?.agency.branding?.productName ?? "Redzy";
  const separador = <div className="mx-2 my-3 border-t border-white/10" role="separator" />;

  return (
    <aside className={cn("hidden shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] md:flex", compacto ? "w-[68px]" : "w-[248px]")}>
      <div className={cn("flex h-16 items-center", compacto ? "justify-center" : "gap-2.5 px-5")}>
        <Isotype variant="white" size={30} />
        {compacto ? null : <span className="font-display text-lg font-extrabold tracking-tight text-white">{productName}</span>}
      </div>

      {user.accounts.length > 0 ? (
        <div className="px-3">
          <DropdownMenu>
            <DropdownTrigger
              title={compacto ? account?.name : undefined}
              aria-label={compacto ? `Cuenta: ${account?.name}` : undefined}
              className={cn(
                "flex w-full items-center rounded-xl border border-white/10 bg-white/[0.04] text-left transition hover:bg-white/[0.07]",
                compacto ? "justify-center p-2" : "gap-2.5 px-3 py-2",
              )}
            >
              <span className="grid size-7 place-items-center rounded-lg bg-brand text-xs font-bold text-white">{account?.name.slice(0, 1)}</span>
              {compacto ? null : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-white">{account?.name}</span>
                    <span className="block truncate text-[11px] text-sidebar-foreground/60">{role ? ROLE_LABEL[role] : ""}</span>
                  </span>
                  <ChevronsUpDown className="size-4 text-sidebar-foreground/50" />
                </>
              )}
            </DropdownTrigger>
            <DropdownContent align="start" className="w-60">
              <DropdownLabel>Cuentas</DropdownLabel>
              {user.accounts.map((a) => (
                <DropdownItem
                  key={a.id}
                  onSelect={() => {
                    setActiveAccount(a.id);
                    qc.clear();
                    router.push("/inicio");
                  }}
                >
                  <span className="grid size-6 place-items-center rounded-md bg-brand-soft text-[11px] font-bold text-brand">{a.name.slice(0, 1)}</span>
                  <span className="flex-1 truncate">{a.name}</span>
                  {a.id === account?.id ? <Check className="!text-brand" /> : null}
                </DropdownItem>
              ))}
            </DropdownContent>
          </DropdownMenu>
        </div>
      ) : null}

      <button
        onClick={onOpenPalette}
        title={compacto ? "Buscar o ir a… (Ctrl K)" : undefined}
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
            <span className="ml-auto">
              <Kbd>Ctrl K</Kbd>
            </span>
          </>
        )}
      </button>

      <nav className="scroll-thin mt-4 flex-1 space-y-0.5 overflow-y-auto px-3">
        {account ? PRIMARY_NAV.map((item) => <NavLink key={item.href} item={item} compacto={compacto} badge={item.badge ? badges[item.badge] : undefined} />) : null}
        {account && secondary.length ? (
          <>
            {compacto ? separador : <p className="px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-wider text-sidebar-foreground/40 uppercase">Más</p>}
            {secondary.map((item) => (
              <NavLink key={item.href} item={item} compacto={compacto} />
            ))}
          </>
        ) : null}
        {user.isPlatformAdmin ? (
          <>
            {compacto ? separador : <p className="px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-wider text-sidebar-foreground/40 uppercase">Panel central</p>}
            {PLATFORM_NAV.map((item) => (
              <NavLink key={item.href} item={item} compacto={compacto} />
            ))}
          </>
        ) : null}
      </nav>

      <div className="space-y-1 border-t border-white/5 p-3">
        <button
          type="button"
          onClick={() => setMenuCompacto(!compacto)}
          aria-label={compacto ? "Expandir menú" : "Contraer menú"}
          title={compacto ? "Expandir menú" : "Contraer menú"}
          className={cn(
            "flex h-8 w-full items-center rounded-lg text-[12.5px] text-sidebar-foreground/60 transition hover:bg-white/5 hover:text-white",
            compacto ? "justify-center" : "gap-2.5 px-3",
          )}
        >
          {compacto ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          {compacto ? null : "Contraer menú"}
        </button>
        <UserMenu
          aria-label={compacto ? "Mi perfil" : undefined}
          triggerClassName={cn("flex w-full items-center rounded-xl py-2 text-left transition hover:bg-white/5", compacto ? "justify-center" : "gap-2.5 px-2")}
        >
          {({ presence }) => (
            <>
              <span className="relative">
                <Avatar name={user.name} src={user.avatarUrl} size={32} />
                <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-sidebar" style={{ background: PRESENCE_COLOR[presence] }} />
              </span>
              {compacto ? null : (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-white">{user.name}</span>
                  <span className="block truncate text-[11px] text-sidebar-foreground/60">{PRESENCE_LABEL[presence]}</span>
                </span>
              )}
            </>
          )}
        </UserMenu>
      </div>
    </aside>
  );
}
