"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Isotype } from "@/components/brand/brand";
import { refreshSession } from "@/lib/api/client";
import { destinoConPasos } from "../destino-con-pasos";
import { useSession } from "../store/session.store";

/**
 * U10 · La raíz «/» decide a dónde entra la persona: al Resumen si su cuenta aún tiene primeros pasos, a la Bandeja en los demás casos.
 * Sin sesión, la Bandeja le pide ingresar como antes.
 */
export function EntradaRaiz() {
  const router = useRouter();
  useEffect(() => {
    let vivo = true;
    void (async () => {
      // Sin tope, una renovación colgada dejaría a la persona en la pantalla de carga: pasados 5 s se sigue a la Bandeja, que ya sabe qué hacer sin sesión.
      if (useSession.getState().status !== "authenticated") await Promise.race([refreshSession(), new Promise((r) => setTimeout(r, 5_000))]);
      const user = useSession.getState().user;
      const destino = user ? await destinoConPasos(user) : null;
      if (vivo) router.replace(destino ?? "/bandeja");
    })();
    return () => {
      vivo = false;
    };
  }, [router]);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4">
      <Isotype size={64} className="animate-pulse" />
      <Loader2 className="size-5 animate-spin text-muted" />
    </div>
  );
}
