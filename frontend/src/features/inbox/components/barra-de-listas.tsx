"use client";

import { Check, ChevronDown, Tag } from "lucide-react";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { useConteoPorEtiqueta } from "../hooks/use-inbox";

/**
 * Las etiquetas como listas, como en WhatsApp: un solo botón con flecha que abre la lista completa (con cuántos chats
 * tiene cada una). Al elegir una, el botón pasa a mostrar su nombre y color, y la Bandeja se filtra (es el mismo filtro
 * «etiqueta» de siempre, que queda en la dirección). Sin etiquetas en el catálogo no se muestra nada.
 */
export function BarraDeListas({ etiquetas, activa, onElegir }: { etiquetas: { id: string; name: string; color: string }[] | undefined; activa?: string; onElegir: (id: string | undefined) => void }) {
  const { data: conteo } = useConteoPorEtiqueta();
  if (!etiquetas?.length) return null;
  const elegida = etiquetas.find((t) => t.id === activa);
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button
          type="button"
          aria-label={elegida ? `Lista: ${elegida.name}` : "Filtrar por lista o etiqueta"}
          className={cn(
            "flex h-8 max-w-full items-center gap-2 self-start rounded-full border px-3 text-[13px] font-medium transition",
            elegida ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground",
          )}
        >
          {elegida ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: elegida.color }} /> : <Tag className="size-4 shrink-0" />}
          <span className="truncate">{elegida ? elegida.name : "Listas"}</span>
          <ChevronDown className="-mr-1 size-4 shrink-0" />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start" className="max-h-80 min-w-60 overflow-y-auto">
        <DropdownItem onSelect={() => onElegir(undefined)}>
          <Tag /> Todas
          {!activa ? <Check className="ml-auto !text-brand" /> : null}
        </DropdownItem>
        {etiquetas.map((t) => (
          <DropdownItem key={t.id} onSelect={() => onElegir(t.id)}>
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.color }} />
            <span className="truncate">{t.name}</span>
            {activa === t.id ? <Check className="ml-auto !text-brand" /> : conteo?.[t.id] ? <span className="ml-auto pl-3 tabular text-[11px] text-muted">{conteo[t.id]}</span> : null}
          </DropdownItem>
        ))}
      </DropdownContent>
    </DropdownMenu>
  );
}
