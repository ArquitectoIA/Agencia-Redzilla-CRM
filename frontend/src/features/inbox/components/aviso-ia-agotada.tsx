import Link from "next/link";
import { Bot } from "lucide-react";

/** Aviso sobre la barra de escribir: la IA de arranque agotó su tope de hoy y el chat quedó con la persona. */
export function AvisoIaAgotada() {
  return (
    <div role="status" data-testid="aviso-ia-agotada" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      <Bot className="size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-56 break-words">
        <strong>La IA de arranque agotó su tope de hoy.</strong> Este chat pasó a una persona. Mañana vuelve sola, o conecta tu propia IA para no depender del tope.
      </p>
      <Link
        href="/agente-ia?pestana=proveedores&guia=1"
        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-amber-900 px-4 text-sm font-bold text-white hover:bg-amber-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900"
      >
        Conectar mi IA
      </Link>
    </div>
  );
}
