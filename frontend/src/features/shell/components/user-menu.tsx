"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useTheme } from "next-themes";
import { BellRing, LogOut, Moon, Sun, User } from "lucide-react";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { useSession } from "@/features/auth/store/session.store";
import { PushSettingsDialog } from "@/features/push";
import { cambiarTema } from "../cambiar-tema";
import { useCerrarSesion } from "../hooks/use-cerrar-sesion";
import { useEstadoDelPlan } from "../hooks/use-estado-del-plan";
import type { GrupoMenu } from "../navigation";
import { ICONO_DEL_PLAN } from "./plan-pastilla";
import { PALABRA_DEL_PLAN, TEXTO_DEL_PLAN, TEXTO_FORZADO_DEL_PLAN } from "./plan-estado";

/**
 * Menú de Perfil en el celular: las demás secciones, cómo está el plan, las notificaciones, el tema y cerrar sesión.
 * En el escritorio la barra lateral usa `PerfilMenu`. `children` pinta el botón que lo abre.
 */
export function UserMenu({
  children,
  triggerClassName,
  align = "start",
  "aria-label": ariaLabel,
  dataTour,
  grupos = [],
  onOpenChange,
}: {
  children: ReactNode;
  triggerClassName?: string;
  align?: "start" | "center" | "end";
  "aria-label"?: string;
  /** Zona del tour de bienvenida (C4) que este botón señala. */
  dataTour?: string;
  /** Bloques de secciones que en esta pantalla no tienen otro acceso (en el celular no hay barra lateral). Ya filtrados por cargo y permiso. */
  grupos?: GrupoMenu[];
  /** Avisa cuando el menú se abre o se cierra (la barra del celular marca «Perfil» como activo mientras está abierto). */
  onOpenChange?: (abierto: boolean) => void;
}) {
  const user = useSession((s) => s.user);
  const { estado } = useEstadoDelPlan();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const cerrarSesion = useCerrarSesion();
  const [pushOpen, setPushOpen] = useState(false);

  if (!user) return null;
  const IconoPlan = ICONO_DEL_PLAN[estado];

  return (
    <>
      <DropdownMenu onOpenChange={onOpenChange}>
        <DropdownTrigger className={triggerClassName} aria-label={ariaLabel} data-tour={dataTour}>
          {children}
        </DropdownTrigger>
        <DropdownContent align={align} side="top" className="w-60">
          {grupos.length ? (
            <>
              {grupos.map((g) => (
                <div key={g.id}>
                  <DropdownLabel>{g.titulo}</DropdownLabel>
                  {g.items.map((item) => (
                    <DropdownItem key={item.href} onSelect={() => router.push(item.href)} className="min-h-11">
                      <item.icon />
                      {item.label}
                    </DropdownItem>
                  ))}
                </div>
              ))}
              <DropdownSeparator />
            </>
          ) : null}
          {/* A8 · Perfil: quién eres y cómo entras (contraseña, Google) */}
          <DropdownItem onSelect={() => router.push("/perfil")} className="min-h-11">
            <User />
            Mi perfil
          </DropdownItem>
          {/* Cómo está el plan: Demo, Activo, Vence o Suspendido. Lleva a Suscripción. */}
          <DropdownItem onSelect={() => router.push("/suscripcion")} className={TEXTO_DEL_PLAN[estado]}>
            <IconoPlan className={cn("!size-4", TEXTO_FORZADO_DEL_PLAN[estado])} />
            Plan {PALABRA_DEL_PLAN[estado]}
          </DropdownItem>
          <DropdownSeparator />
          <DropdownItem onSelect={() => setPushOpen(true)}>
            <BellRing />
            Notificaciones
          </DropdownItem>
          <DropdownItem onSelect={() => cambiarTema(setTheme, theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Sun /> : <Moon />}
            Tema {theme === "dark" ? "claro" : "oscuro"}
          </DropdownItem>
          <DropdownItem onSelect={cerrarSesion} className="text-danger">
            <LogOut className="!text-danger" />
            Cerrar sesión
          </DropdownItem>
        </DropdownContent>
      </DropdownMenu>
      <PushSettingsDialog open={pushOpen} onOpenChange={setPushOpen} />
    </>
  );
}
