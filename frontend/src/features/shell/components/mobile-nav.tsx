"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/ui/primitives";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useInboxCounts } from "@/features/inbox/hooks/use-inbox";
import { PRESENCE_COLOR } from "@/features/team";
import { cn } from "@/lib/utils";
import { useBroadcastsAccess } from "@/features/broadcasts";
import { PRIMARY_NAV, SECONDARY_NAV, entradasVisibles } from "../navigation";
import { UserMenu } from "./user-menu";

/** ¿La ruta es una conversación abierta (`/bandeja/<id>`)? */
export const estaEnUnChat = (pathname: string) => /^\/bandeja\/[^/]+/.test(pathname);

/** PWA: navegación al alcance del pulgar (Ley de Fitts). */
export function MobileNav() {
  const pathname = usePathname();
  const user = useSession((s) => s.user);
  const { data: counts } = useInboxCounts();
  const role = useActiveAccount()?.role;
  const difusiones = useBroadcastsAccess().canSend;
  // La barra de abajo solo tiene las cinco principales: Difusiones se alcanza desde «Perfil», y solo con permiso.
  const secciones = entradasVisibles(SECONDARY_NAV, role, { difusiones }).filter((i) => i.permiso === "difusiones");
  // Dentro de una conversación la barra inferior le quita espacio a la escritura; se vuelve con «Volver».
  if (estaEnUnChat(pathname)) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {PRIMARY_NAV.map((item) => {
        const active = pathname.startsWith(item.href);
        const Icon = item.icon;
        const badge = item.badge === "inbox" ? counts?.unanswered : 0;
        return (
          <Link key={item.href} href={item.href} className={cn("relative flex h-14 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-muted", active && "text-brand")}>
            <Icon className="size-5" />
            {item.label}
            {badge ? <span className="absolute top-1.5 right-[calc(50%-18px)] min-w-4 rounded-full bg-brand px-1 text-[10px] leading-4 text-white">{badge}</span> : null}
          </Link>
        );
      })}
      {/* En el celular no hay barra lateral: el menú de la persona (estado, avisos, tema, cerrar sesión) vive aquí. */}
      {user ? (
        <UserMenu
          align="end"
          aria-label="Mi perfil"
          secciones={secciones}
          triggerClassName="relative flex h-14 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-muted"
        >
          {({ presence }) => (
            <>
              <span className="relative">
                <Avatar name={user.name} src={user.avatarUrl} size={22} />
                <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface" style={{ background: PRESENCE_COLOR[presence] }} />
              </span>
              Perfil
            </>
          )}
        </UserMenu>
      ) : null}
    </nav>
  );
}
