"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { refreshSession } from "@/lib/api/client";
import { authService } from "../api/auth.service";
import { destinoDeEntrada } from "../google";
import { destinoConPasos } from "../destino-con-pasos";
import { useSession } from "../store/session.store";
import { AccesoMarco, ENLACE_ACCESO } from "./acceso-marco";

/**
 * A donde vuelve Google cuando la persona ya tiene cuenta: el servidor dejó la cookie de sesión y aquí se canjea por la sesión
 * (la misma renovación que usa la app) y se entra. No hay nada que escribir.
 */
export function IngresoGoogle() {
  const router = useRouter();
  const [fallo, setFallo] = useState<"sin-cuenta" | "sesion" | null>(null);
  const empezo = useRef(false);

  useEffect(() => {
    if (empezo.current) return;
    empezo.current = true;
    void (async () => {
      const ok = await refreshSession();
      const user = useSession.getState().user;
      if (!ok || !user) return setFallo("sesion");
      const destino = destinoDeEntrada(user);
      if (!destino) {
        // Sin ninguna cuenta activa no hay a dónde entrar: se cierra la sesión que acaba de abrir el servidor.
        void authService.logout().catch(() => undefined);
        return setFallo("sin-cuenta");
      }
      router.replace((await destinoConPasos(user)) ?? destino);
    })();
  }, [router]);

  return (
    <AccesoMarco conRedzy titulo={fallo ? "No pudimos entrar" : "Entrando…"}
      subtitulo={fallo === "sin-cuenta" ? "Tu usuario todavía no tiene ninguna cuenta activa. Pide a quien te invitó que te la active." : fallo ? "No se pudo abrir la sesión. Intenta de nuevo desde el ingreso." : "Un momento, abriendo tu cuenta."}>
      {fallo ? (
        <Link href="/login" className={ENLACE_ACCESO}>
          Volver al ingreso
        </Link>
      ) : (
        <div role="status" aria-label="Entrando" className="grid h-11 place-items-center">
          <Loader2 className="size-6 animate-spin text-(--acento)" />
        </div>
      )}
    </AccesoMarco>
  );
}
