"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** El resumen que la IA escribe con cada conversación, como una cita corta bajo el embudo; «Ver más» abre el texto completo. */
export function ResumenIA({ texto }: { texto: string | null }) {
  const [abierto, setAbierto] = useState(false);
  const largo = (texto?.length ?? 0) > 180;
  return (
    <div className="w-full border-t border-border pt-4">
      <h3 className="mb-1 text-[15px] font-semibold text-foreground">Resumen del cliente</h3>
      <p className={cn("text-[14px] leading-relaxed text-foreground/90", texto ? "" : "text-muted italic", !abierto && "line-clamp-2")}>{texto ?? "Todavía no hay suficiente información para un resumen."}</p>
      {largo ? (
        <button type="button" onClick={() => setAbierto((v) => !v)} className="mt-1 cursor-pointer text-[12.5px] font-medium text-brand hover:underline" aria-expanded={abierto}>
          {abierto ? "Ver menos" : "Ver más"}
        </button>
      ) : null}
    </div>
  );
}
