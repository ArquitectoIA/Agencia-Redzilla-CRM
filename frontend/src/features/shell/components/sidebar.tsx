"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, LogOut, Moon, Search, Sun } from "lucide-react";
import { Isotype } from "@/components/brand/brand";
import { Avatar, Kbd } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { authService } from "@/features/auth/api/auth.service";
import { ROLE_LABEL } from "@/features/auth/types";
import { useInboxCounts } from "@/features/inbox/hooks/use-inbox";
import { detachDeviceFromServer } from "@/features/push";
import { useTaskCounts } from "@/features/tasks";
import { PRESENCE_COLOR, PRESENCE_LABEL, useMembers, useTeamMutations, type Presence } from "@/features/team";
import { disconnectRealtime } from "@/lib/realtime/socket";
import { cn } from "@/lib/utils";
import { PLATFORM_NAV, PRIMARY_NAV, SECONDARY_NAV, type NavItem } from "../navigation";

function NavLink({ item, badge }: { item: NavItem; badge?: number }) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium text-sidebar-foreground/80 transition hover:bg-white/5 hover:text-white",
        active && "bg-white/[0.08] text-sidebar-active",
      )}
    >
      {active ? <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-brand" /> : null}
      <Icon className={cn("size-[18px] shrink-0", active ? "text-brand" : "text-sidebar-foreground/60 group-hover:text-white")} />
      <span className="truncate">{item.label}</span>
      {badge ? (
        <span className="ml-auto min-w-5 rounded-full bg-brand px-1.5 text-center text-[11px] leading-5 font-semibold text-white tabular">{badge > 99 ? "99+" : badge}</span>
      ) : null}
    </Link>
  );
}

export function Sidebar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const user = useSession((s) => s.user)!;
  const setActiveAccount = useSession((s) => s.setActiveAccount);
  const clear = useSession((s) => s.clear);
  const account = useActiveAccount();
  const role = account?.role;
  const { data: counts } = useInboxCounts();
  const { data: taskCounts } = useTaskCounts();
  const { data: team } = useMembers();
  const { presence } = useTeamMutations();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const me = team?.members.find((m) => m.userId === user.id);
  const myPresence: Presence = me?.presence ?? "ONLINE";

  const badges = { inbox: counts ? (role === "ADVISOR" ? counts.mine : counts.unanswered) : 0, tasks: taskCounts?.overdue ?? 0 };
  const secondary = SECONDARY_NAV.filter((i) => !i.roles || (role && i.roles.includes(role)));
  const productName = account?.agency.branding?.productName ?? "Redzy";

  async function logout() {
    // Antes de cerrar la sesión (hace falta el token): este dispositivo deja de recibir los avisos de esta persona.
    await detachDeviceFromServer().catch(() => undefined);
    await authService.logout().catch(() => undefined);
    disconnectRealtime();
    qc.clear();
    clear();
    router.replace("/login");
  }

  return (
    <aside className="hidden w-[248px] shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <Isotype variant="white" size={30} />
        <span className="font-display text-lg font-extrabold tracking-tight text-white">{productName}</span>
      </div>

      {user.accounts.length > 0 ? (
        <div className="px-3">
          <DropdownMenu>
            <DropdownTrigger className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left transition hover:bg-white/[0.07]">
              <span className="grid size-7 place-items-center rounded-lg bg-brand text-xs font-bold text-white">{account?.name.slice(0, 1)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-white">{account?.name}</span>
                <span className="block truncate text-[11px] text-sidebar-foreground/60">{role ? ROLE_LABEL[role] : ""}</span>
              </span>
              <ChevronsUpDown className="size-4 text-sidebar-foreground/50" />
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
        className="mx-3 mt-3 flex h-9 items-center gap-2 rounded-lg bg-white/[0.04] px-3 text-[13px] text-sidebar-foreground/60 transition hover:bg-white/[0.07]"
      >
        <Search className="size-4" />
        Buscar o ir a…
        <span className="ml-auto">
          <Kbd>Ctrl K</Kbd>
        </span>
      </button>

      <nav className="scroll-thin mt-4 flex-1 space-y-0.5 overflow-y-auto px-3">
        {account
          ? PRIMARY_NAV.map((item) => <NavLink key={item.href} item={item} badge={item.badge ? badges[item.badge] : undefined} />)
          : null}
        {account && secondary.length ? (
          <>
            <p className="px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-wider text-sidebar-foreground/40 uppercase">Más</p>
            {secondary.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </>
        ) : null}
        {user.isPlatformAdmin ? (
          <>
            <p className="px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-wider text-sidebar-foreground/40 uppercase">Panel central</p>
            {PLATFORM_NAV.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </>
        ) : null}
      </nav>

      <div className="border-t border-white/5 p-3">
        <DropdownMenu>
          <DropdownTrigger className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-white/5">
            <span className="relative">
              <Avatar name={user.name} src={user.avatarUrl} size={32} />
              <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-sidebar" style={{ background: PRESENCE_COLOR[myPresence] }} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-white">{user.name}</span>
              <span className="block truncate text-[11px] text-sidebar-foreground/60">{PRESENCE_LABEL[myPresence]}</span>
            </span>
          </DropdownTrigger>
          <DropdownContent align="start" side="top" className="w-60">
            <DropdownLabel>Estado</DropdownLabel>
            {(["ONLINE", "BUSY", "OFFLINE"] as Presence[]).map((p) => (
              <DropdownItem key={p} onSelect={() => presence.mutate(p)}>
                <span className="size-2.5 rounded-full" style={{ background: PRESENCE_COLOR[p] }} />
                {PRESENCE_LABEL[p]}
                {p === myPresence ? <Check className="ml-auto !text-brand" /> : null}
              </DropdownItem>
            ))}
            <DropdownSeparator />
            <DropdownItem onSelect={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun /> : <Moon />}
              Tema {theme === "dark" ? "claro" : "oscuro"}
            </DropdownItem>
            <DropdownItem onSelect={logout} className="text-danger">
              <LogOut className="!text-danger" />
              Cerrar sesión
            </DropdownItem>
          </DropdownContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
