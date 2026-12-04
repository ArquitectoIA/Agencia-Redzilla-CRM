"use client";

import { Check, ChevronDown, Star, Tag } from "lucide-react";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { useConteoFavoritos, useConteoPorEtiqueta } from "../hooks/use-inbox";

/**
 * Las listas, como en WhatsApp: un solo botón con flecha que abre «Todas», «Favoritos» (con cuántos chats tiene) y las
 * etiquetas (también con su cuenta). Al elegir una, el botón pasa a mostrar su nombre y la Bandeja se filtra (son los
 * filtros «etiqueta» y «favoritos» de siempre, que quedan en la dirección). Solo se puede elegir una a la vez.
 */
export function BarraDeListas({
  etiquetas,
  activa,
  favoritos = false,
  onElegir,
  onFavoritos,
}: {
  etiquetas: { id: string; name: string; color: string }[] | undefined;
  activa?: string;
  favoritos?: boolean;
  onElegir: (id: string | undefined) => void;
  onFavoritos: () => void;
}) {
  const { data: conteo } = useConteoPorEtiqueta();
  const { data: favs } = useConteoFavoritos();
  const elegida = etiquetas?.find((t) => t.id === activa);
  const nFavoritos = favs?.count ?? 0;
  const sinElegir = !elegida && !favoritos;
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button
          type="button"
          aria-label={favoritos ? "Lista: Favoritos" : elegida ? `Lista: ${elegida.name}` : "Filtrar por lista o etiqueta"}
          className={cn(
            "flex h-8 max-w-full items-center gap-2 self-start rounded-full border px-3 text-[13px] font-medium transition",
            sinElegir ? "border-border text-muted hover:text-foreground" : "border-foreground bg-foreground text-background",
          )}
        >
          {favoritos ? <Star className="size-4 shrink-0 fill-current" /> : elegida ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: elegida.color }} /> : <Tag className="size-4 shrink-0" />}
          <span className="truncate">{favoritos ? "Favoritos" : elegida ? elegida.name : "Listas"}</span>
          <ChevronDown className="-mr-1 size-4 shrink-0" />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start" className="max-h-80 min-w-60 overflow-y-auto">
        <DropdownItem onSelect={() => onElegir(undefined)}>
          <Tag /> Todas
          {sinElegir ? <Check className="ml-auto !text-brand" /> : null}
        </DropdownItem>
        <DropdownItem onSelect={onFavoritos}>
          <Star /> Favoritos
          {favoritos ? <Check className="ml-auto !text-brand" /> : nFavoritos > 0 ? <span className="ml-auto pl-3 tabular text-[11px] text-muted">{nFavoritos}</span> : null}
        </DropdownItem>
        {etiquetas?.length ? <DropdownSeparator /> : null}
        {etiquetas?.map((t) => (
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
