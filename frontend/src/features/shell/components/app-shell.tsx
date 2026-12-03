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
import { VistaSync } from "./vista-sync";
import { CommandPalette } from "./command-palette";
import { PushBootstrap } from "@/features/push";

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
  const router = useRouter();
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);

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
    <div className="flex h-dvh overflow-hidden">
      <BrandingStyle />
      <RealtimeBridge />
      <PushBootstrap />
      <VistaSync />
      <Sidebar onOpenPalette={() => setPaletteOpen(true)} />
      <main className={cn("relative flex min-w-0 flex-1 flex-col overflow-y-auto md:pb-0", estaEnUnChat(pathname) ? "pb-0" : "pb-16")}>{children}</main>
      <MobileNav />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
