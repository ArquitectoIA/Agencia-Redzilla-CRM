"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useInboxCounts } from "@/features/inbox/hooks/use-inbox";
import { cn } from "@/lib/utils";
import { PRIMARY_NAV } from "../navigation";

/** PWA: navegación al alcance del pulgar (Ley de Fitts). */
export function MobileNav() {
  const pathname = usePathname();
  const { data: counts } = useInboxCounts();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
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
    </nav>
  );
}
