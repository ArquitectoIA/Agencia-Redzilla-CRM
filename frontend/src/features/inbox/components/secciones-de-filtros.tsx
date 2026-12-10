"use client";

import { Filter, Settings2, Sparkles, Star } from "lucide-react";
import { Avatar } from "@/components/ui/primitives";
import type { Channel } from "@/features/settings/api/settings.service";
import type { Member } from "@/features/team/types";
import type { Pipeline } from "@/features/pipeline/types";
import { useConteoFavoritos, useConteoPorEtiqueta } from "../hooks/use-inbox";
import { ChannelIcon } from "./channel-icon";
import { FILA, Cantidad, Seccion } from "./panel-de-filtros-base";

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
    <Seccion id="asesores" titulo="Asesores" marcadas={elegidos.length} onQuitar={onQuitar}>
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
    <Seccion id="etiquetas" titulo="Etiquetas" marcadas={elegidas.length} onQuitar={onQuitar}>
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

/**
 * Las etiquetas «del sistema»: las pone la IA sola, en español. Van aparte de las del equipo, con una nota y una chispa
 * del color de cada etiqueta en lugar del punto, para que se distingan a simple vista. Se marcan varias a la vez.
 */
export function SeccionDeEtiquetasDelSistema({ etiquetas, elegidas, onAlternar, onQuitar }: { etiquetas: { id: string; name: string; color: string }[] | undefined; elegidas: string[]; onAlternar: (id: string) => void; onQuitar: () => void }) {
  const { data: conteo } = useConteoPorEtiqueta();
  if (!etiquetas?.length) return null;
  return (
    <Seccion id="sistema" titulo="Etiquetas del sistema" marcadas={elegidas.length} onQuitar={onQuitar}>
      <p className="px-2.5 pb-1 text-[11.5px] leading-snug text-muted">Las pone la IA sola. Puedes cambiarles el nombre y el color.</p>
      {etiquetas.map((t) => (
        <button key={t.id} type="button" aria-pressed={elegidas.includes(t.id)} onClick={() => onAlternar(t.id)} className={FILA}>
          <Sparkles aria-hidden className="size-[18px] shrink-0" strokeWidth={2} style={{ color: t.color }} />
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
    <Seccion id="canales" titulo="Canales y números" marcadas={elegidos.length} onQuitar={onQuitar}>
      {canales.map((c) => (
        <button key={c.id} type="button" aria-pressed={elegidos.includes(c.id)} onClick={() => onAlternar(c.id)} title={c.displayIdentifier ? `${c.name} · ${c.displayIdentifier}` : c.name} className={FILA}>
          <ChannelIcon type={c.type} className="size-[18px] shrink-0" />
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
        </button>
      ))}
    </Seccion>
  );
}

/** Los embudos de ventas como filtro: se marcan varios a la vez. Pasa el chat de quien esté en cualquiera de los elegidos. */
export function SeccionDeEmbudos({ embudos, elegidos, onAlternar, onQuitar }: { embudos: Pipeline[] | undefined; elegidos: string[]; onAlternar: (id: string) => void; onQuitar: () => void }) {
  if (!embudos?.length) return null;
  return (
    <Seccion id="embudos" titulo="Embudos" marcadas={elegidos.length} onQuitar={onQuitar}>
      {embudos.map((p) => (
        <button key={p.id} type="button" aria-pressed={elegidos.includes(p.id)} onClick={() => onAlternar(p.id)} title={p.channel?.displayIdentifier ? `${p.name} · ${p.channel.displayIdentifier}` : p.name} className={FILA}>
          {p.channel ? <ChannelIcon type={p.channel.type} className="size-[18px] shrink-0" /> : <Filter aria-hidden className="size-[18px] shrink-0 text-muted transition-colors group-hover:text-foreground group-aria-pressed:text-brand" strokeWidth={1.75} />}
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
        </button>
      ))}
    </Seccion>
  );
}

/**
 * Las etapas de cada embudo como filtro: se marcan varias a la vez, de uno o de varios embudos. Con más de un embudo, las
 * etapas van agrupadas bajo el nombre de su embudo. Pasa el chat de quien tenga una oportunidad en cualquiera de las elegidas.
 */
export function SeccionDeEtapas({ embudos, elegidas, onAlternar, onQuitar }: { embudos: Pipeline[] | undefined; elegidas: string[]; onAlternar: (id: string) => void; onQuitar: () => void }) {
  const conEtapas = (embudos ?? []).filter((p) => p.stages?.length);
  if (!conEtapas.length) return null;
  return (
    <Seccion id="etapas" titulo="Etapas" marcadas={elegidas.length} onQuitar={onQuitar}>
      {conEtapas.map((p) => (
        <div key={p.id} role="group" aria-label={p.name}>
          {conEtapas.length > 1 ? <p className="truncate px-2.5 pt-1.5 pb-0.5 text-[11px] font-medium text-muted">{p.name}</p> : null}
          {[...p.stages]
            .sort((a, b) => a.position - b.position)
            .map((e) => (
              <button key={e.id} type="button" aria-pressed={elegidas.includes(e.id)} onClick={() => onAlternar(e.id)} title={conEtapas.length > 1 ? `${e.name} · ${p.name}` : e.name} className={FILA}>
                <span aria-hidden className="grid size-[18px] shrink-0 place-items-center">
                  <span className="size-2.5 rounded-full" style={{ background: e.color ?? "var(--color-muted)" }} />
                </span>
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
              </button>
            ))}
        </div>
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
