import { cn } from "@/lib/utils";
import { urlDeGoogle, type OrigenGoogle } from "../google";
import { IconoGoogle } from "./canal-icons";

/**
 * «Continuar con Google». Es un enlace y no un botón con código: abrirlo es una navegación completa (en el celular
 * abre el selector de cuentas del teléfono) y funciona aunque la página todavía no haya terminado de cargar.
 */
export function BotonGoogle({ origen, className }: { origen: OrigenGoogle; className?: string }) {
  return (
    <a
      href={urlDeGoogle(origen)}
      className={cn(
        "inline-flex h-11 min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white text-[13px] font-semibold text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50 active:bg-zinc-100",
        className,
      )}
    >
      <IconoGoogle className="size-5" /> Continuar con Google
    </a>
  );
}
