"use client";

import type { ReactNode } from "react";
import { Settings2, Star } from "lucide-react";
import { Avatar } from "@/components/ui/primitives";
import type { Channel } from "@/features/settings/api/settings.service";
import type { Member } from "@/features/team/types";
import { cn } from "@/lib/utils";
import { useConteoFavoritos, useConteoPorEtiqueta } from "../hooks/use-inbox";
import { ChannelIcon } from "./channel-icon";
import { FILA, Cantidad } from "./panel-de-filtros-base";

/** Una sección de la columna de filtros: título pequeño, y «Quitar» cuando hay algo marcado. */
export function Seccion({ titulo, marcadas, onQuitar, borde = true, children }: { titulo: string; marcadas: number; onQuitar: () => void; borde?: boolean; children: ReactNode }) {
  return (
    <section aria-label={titulo} className={cn("mt-1 pt-1", borde && "border-t border-border")}>
      <div className="flex items-center px-2.5 pt-1.5 pb-1">
        <h2 className="text-[11px] font-semibold tracking-wide text-muted uppercase">{titulo}</h2>
        {marcadas > 0 ? (
          <button type="button" onClick={onQuitar} className="ml-auto cursor-pointer text-[11.5px] font-semibold text-brand hover:underline">
            Quitar
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** «Favoritos»: una fila suelta, aparte de los grupos, justo debajo de «Todas». */
export function FilaDeFavoritos({ activa, onClick }: { activa: boolean; onClick: () => void }) {
  const { data } = useConteoFavoritos();
  const n = data?.count ?? 0;
  return (
    <button type="button" aria-pressed={activa} onClick={onClick} className={FILA}>
      <Star aria-hidden className="size-[18px] shrink-0 text-muted transition-colors group-hover:text-foreground group-aria-pressed:text-brand" strokeWidth={1.75} />
      Favoritos
      {n > 0 ? <Cantidad n={n} /> : null}
    </button>
  );
}

/** Los asesores del equipo como filtro: se marcan varios a la vez. */
export function SeccionDeAsesores({ miembros, elegidos, onAlternar, onQuitar }: { miembros: Member[]; elegidos: string[]; onAlternar: (id: string) => void; onQuitar: () => void }) {
  const activos = miembros.filter((m) => m.isActive);
  if (!activos.length) return null;
  return (
    <Seccion titulo="Asesores" marcadas={elegidos.length} onQuitar={onQuitar}>
      {activos.map((m) => (
        <button key={m.userId} type="button" aria-pressed={elegidos.includes(m.userId)} onClick={() => onAlternar(m.userId)} className={FILA}>
          <Avatar name={m.name} src={m.avatarUrl} size={20} />
          <span className="min-w-0 flex-1 truncate">{m.name}</span>
        </button>
      ))}
    </Seccion>
  );
}

/** Las etiquetas que se van a filtrar, con su color y cuántos chats tiene cada una: se marcan varias a la vez. */
export function SeccionDeEtiquetas({ etiquetas, elegidas, onAlternar, onQuitar }: { etiquetas: { id: string; name: string; color: string }[] | undefined; elegidas: string[]; onAlternar: (id: string) => void; onQuitar: () => void }) {
  const { data: conteo } = useConteoPorEtiqueta();
  if (!etiquetas?.length) return null;
  return (
    <Seccion titulo="Etiquetas" marcadas={elegidas.length} onQuitar={onQuitar}>
      {etiquetas.map((t) => (
        <button key={t.id} type="button" aria-pressed={elegidas.includes(t.id)} onClick={() => onAlternar(t.id)} className={FILA}>
          <span aria-hidden className="grid size-[18px] shrink-0 place-items-center">
            <span className="size-2.5 rounded-full" style={{ background: t.color }} />
          </span>
          <span className="min-w-0 flex-1 truncate">{t.name}</span>
          {conteo?.[t.id] ? <Cantidad n={conteo[t.id]!} /> : null}
        </button>
      ))}
    </Seccion>
  );
}

/** Los canales y números como filtro: se marcan varios a la vez. */
export function SeccionDeCanales({ canales, elegidos, onAlternar, onQuitar }: { canales: Channel[]; elegidos: string[]; onAlternar: (id: string) => void; onQuitar: () => void }) {
  if (!canales.length) return null;
  return (
    <Seccion titulo="Canales y números" marcadas={elegidos.length} onQuitar={onQuitar}>
      {canales.map((c) => (
        <button key={c.id} type="button" aria-pressed={elegidos.includes(c.id)} onClick={() => onAlternar(c.id)} title={c.displayIdentifier ? `${c.name} · ${c.displayIdentifier}` : c.name} className={FILA}>
          <ChannelIcon type={c.type} className="size-[18px] shrink-0" />
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
        </button>
      ))}
    </Seccion>
  );
}

/** El botón de arriba de la lista: abre la administración de etiquetas (crear, renombrar, colorear, borrar). */
export function BotonAdministrarEtiquetas({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Administrar etiquetas"
      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-sm font-medium text-foreground transition hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand"
    >
      <Settings2 className="size-4" />
      Etiquetas
    </button>
  );
}
