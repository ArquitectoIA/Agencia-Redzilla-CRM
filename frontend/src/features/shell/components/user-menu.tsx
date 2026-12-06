"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { BellRing, Check, LogOut, Moon, Sun } from "lucide-react";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { authService } from "@/features/auth/api/auth.service";
import { useSession } from "@/features/auth/store/session.store";
import { PushSettingsDialog, detachDeviceFromServer } from "@/features/push";
import { PRESENCE_COLOR, PRESENCE_LABEL, useMembers, useTeamMutations, type Presence } from "@/features/team";
import { disconnectRealtime } from "@/lib/realtime/socket";
import type { NavItem } from "../navigation";

/**
 * Menú de la persona (estado, tema, avisos y cerrar sesión). Lo comparten la barra lateral del escritorio y la
 * navegación del celular, así cualquier rol lo alcanza en cualquier pantalla. `children` pinta el botón que lo abre.
 */
export function UserMenu({
  children,
  triggerClassName,
  align = "start",
  "aria-label": ariaLabel,
  secciones = [],
}: {
  children: (state: { presence: Presence }) => ReactNode;
  triggerClassName?: string;
  align?: "start" | "center" | "end";
  "aria-label"?: string;
  /** Secciones que en esta pantalla no tienen otro acceso (en el celular no hay barra lateral). Ya filtradas por permiso. */
  secciones?: NavItem[];
}) {
  const user = useSession((s) => s.user);
  const clear = useSession((s) => s.clear);
  const { data: team } = useMembers();
  const { presence } = useTeamMutations();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const [pushOpen, setPushOpen] = useState(false);

  if (!user) return null;
  const myPresence: Presence = team?.members.find((m) => m.userId === user.id)?.presence ?? "ONLINE";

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
    <>
      <DropdownMenu>
        <DropdownTrigger className={triggerClassName} aria-label={ariaLabel}>
          {children({ presence: myPresence })}
        </DropdownTrigger>
        <DropdownContent align={align} side="top" className="w-60">
          {secciones.length ? (
            <>
              <DropdownLabel>Secciones</DropdownLabel>
              {secciones.map((item) => (
                <DropdownItem key={item.href} onSelect={() => router.push(item.href)}>
                  <item.icon />
                  {item.label}
                </DropdownItem>
              ))}
              <DropdownSeparator />
            </>
          ) : null}
          <DropdownLabel>Estado</DropdownLabel>
          {(["ONLINE", "BUSY", "OFFLINE"] as Presence[]).map((p) => (
            <DropdownItem key={p} onSelect={() => presence.mutate(p)}>
              <span className="size-2.5 rounded-full" style={{ background: PRESENCE_COLOR[p] }} />
              {PRESENCE_LABEL[p]}
              {p === myPresence ? <Check className="ml-auto !text-brand" /> : null}
            </DropdownItem>
          ))}
          <DropdownSeparator />
          <DropdownItem onSelect={() => setPushOpen(true)}>
            <BellRing />
            Avisos en este dispositivo
          </DropdownItem>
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
      <PushSettingsDialog open={pushOpen} onOpenChange={setPushOpen} />
    </>
  );
}
