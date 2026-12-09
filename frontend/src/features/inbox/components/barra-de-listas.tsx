"use client";

import { useState } from "react";
import { Check, ChevronDown, Inbox, Plus, Settings2, Star, Tag } from "lucide-react";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { cn } from "@/lib/utils";
import { AdministrarEtiquetas } from "./administrar-etiquetas";
import { NuevaEtiqueta } from "./nueva-etiqueta";
import { useConteoFavoritos, useConteoPorEtiqueta } from "../hooks/use-inbox";

/**
 * Las etiquetas como filtro, al estilo WhatsApp: un solo botón con flecha que abre «Todas», «Favoritos» (con cuántos
 * chats tiene) y las etiquetas (también con su cuenta). «Todas» y «Favoritos» son excluyentes entre sí y con las etiquetas;
 * las etiquetas se pueden marcar varias a la vez y la lista muestra los chats que tengan cualquiera de ellas. Todo queda
 * en la dirección («etiqueta» y «favoritos»).
 */
export function BarraDeListas({
  etiquetas,
  activas,
  favoritos = false,
  enPanel = false,
  onAlternar,
  onTodas,
  onFavoritos,
}: {
  etiquetas: { id: string; name: string; color: string }[] | undefined;
  activas: string[];
  favoritos?: boolean;
  /** Dentro del panel de filtros: el botón es una fila del panel y no una píldora suelta. */
  enPanel?: boolean;
  onAlternar: (id: string) => void;
  onTodas: () => void;
  onFavoritos: () => void;
}) {
  const { data: conteo } = useConteoPorEtiqueta();
  const rol = useActiveAccount()?.role;
  const puedeAdministrar = !!rol && ["OWNER", "ADMIN", "MANAGER"].includes(rol);
  const [administrando, setAdministrando] = useState(false);
  const [creando, setCreando] = useState(false);
  const { data: favs } = useConteoFavoritos();
  const elegidas = (etiquetas ?? []).filter((t) => activas.includes(t.id));
  const nFavoritos = favs?.count ?? 0;
  const sinElegir = !elegidas.length && !favoritos;
  const texto = favoritos ? "Favoritos" : elegidas.length > 1 ? `${elegidas.length} etiquetas` : elegidas[0]?.name ?? "Etiquetas";
  return (
    <>
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button
          type="button"
          aria-label={favoritos ? "Etiqueta: Favoritos" : elegidas.length ? `Etiquetas: ${elegidas.map((t) => t.name).join(", ")}` : "Filtrar por etiqueta"}
          className={cn(
            enPanel
              ? "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition"
              : "flex h-8 max-w-full items-center gap-2 self-start rounded-full border px-3 text-[13px] font-medium transition",
            enPanel
              ? sinElegir ? "font-medium text-foreground hover:bg-surface-2" : "bg-brand/10 font-bold text-brand"
              : sinElegir ? "border-border text-muted hover:text-foreground" : "border-foreground bg-foreground text-background",
          )}
        >
          {favoritos ? (
            <Star className="size-4 shrink-0 fill-current" />
          ) : elegidas.length === 1 ? (
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: elegidas[0]!.color }} />
          ) : (
            <Tag className="size-4 shrink-0" />
          )}
          <span className="truncate">{texto}</span>
          <ChevronDown className={cn("size-4 shrink-0", enPanel ? "ml-auto" : "-mr-1")} />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start" className="max-h-80 min-w-60 overflow-y-auto">
        <DropdownItem onSelect={onTodas}>
          <Inbox /> Todas
          {sinElegir ? <Check className="ml-auto !text-brand" /> : null}
        </DropdownItem>
        <DropdownItem onSelect={onFavoritos}>
          <Star /> Favoritos
          {favoritos ? <Check className="ml-auto !text-brand" /> : nFavoritos > 0 ? <span className="ml-auto pl-3 tabular text-[11px] text-muted">{nFavoritos}</span> : null}
        </DropdownItem>
        {etiquetas?.length ? <DropdownSeparator /> : null}
        {etiquetas?.map((t) => {
          const marcada = activas.includes(t.id);
          return (
            <DropdownItem
              key={t.id}
              role="menuitemcheckbox"
              aria-checked={marcada}
              // El menú sigue abierto para poder marcar varias etiquetas seguidas.
              onSelect={(e) => {
                e.preventDefault();
                onAlternar(t.id);
              }}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.color }} />
              <span className="truncate">{t.name}</span>
              {marcada ? <Check className="ml-auto !text-brand" /> : conteo?.[t.id] ? <span className="ml-auto pl-3 tabular text-[11px] text-muted">{conteo[t.id]}</span> : null}
            </DropdownItem>
          );
        })}
        {puedeAdministrar ? (
          <>
            <DropdownSeparator />
            <DropdownItem onSelect={() => setCreando(true)}>
              <Plus /> Nueva etiqueta
            </DropdownItem>
            <DropdownItem onSelect={() => setAdministrando(true)}>
              <Settings2 /> Administrar etiquetas
            </DropdownItem>
          </>
        ) : null}
      </DropdownContent>
    </DropdownMenu>
    {puedeAdministrar ? <AdministrarEtiquetas open={administrando} onOpenChange={setAdministrando} /> : null}
    {puedeAdministrar ? <NuevaEtiqueta open={creando} onOpenChange={setCreando} /> : null}
    </>
  );
}
