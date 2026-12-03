"use client";

import { useState } from "react";
import { Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { buscarEmojis, CATEGORIAS_DE_EMOJIS } from "../lib/emojis";

/** Selector de emojis para la caja de respuesta: por categoría o buscando una palabra («gracias», «dinero»…). */
export function EmojiPicker({ alElegir, disabled }: { alElegir: (emoji: string) => void; disabled?: boolean }) {
  const [consulta, setConsulta] = useState("");
  const [categoria, setCategoria] = useState(CATEGORIAS_DE_EMOJIS[0]!.id);
  const encontrados = buscarEmojis(consulta);
  const buscando = consulta.trim().length > 0;
  const lista = buscando ? encontrados : (CATEGORIAS_DE_EMOJIS.find((c) => c.id === categoria)?.items.map(([e]) => e) ?? []);

  return (
    <Popover
      align="start"
      side="top"
      className="w-[320px]"
      trigger={
        <Button type="button" size="icon-sm" variant="ghost" aria-label="Emojis" title="Emojis" disabled={disabled}>
          <Smile />
        </Button>
      }
    >
      <input
        value={consulta}
        onChange={(e) => setConsulta(e.target.value)}
        placeholder="Buscar emoji (gracias, dinero…)"
        aria-label="Buscar emoji"
        className="mb-2 h-8 w-full rounded-lg border border-border bg-surface-2/60 px-2.5 text-[13px] outline-none focus:border-brand/40"
      />
      {!buscando ? (
        <div className="mb-2 flex gap-1" role="tablist" aria-label="Categorías de emojis">
          {CATEGORIAS_DE_EMOJIS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={categoria === c.id}
              title={c.nombre}
              onClick={() => setCategoria(c.id)}
              className={cn("grid size-8 place-items-center rounded-lg text-lg transition", categoria === c.id ? "bg-brand-soft" : "hover:bg-surface-2")}
            >
              {c.icono}
            </button>
          ))}
        </div>
      ) : null}
      <div className="scroll-thin grid max-h-48 grid-cols-8 gap-0.5 overflow-y-auto" role="listbox" aria-label="Emojis">
        {lista.map((emoji) => (
          <button key={emoji} type="button" role="option" aria-selected={false} onClick={() => alElegir(emoji)} className="grid size-9 place-items-center rounded-lg text-xl transition hover:bg-surface-2">
            {emoji}
          </button>
        ))}
        {!lista.length ? <p className="col-span-8 py-4 text-center text-[13px] text-muted">No hay emojis para esa búsqueda</p> : null}
      </div>
    </Popover>
  );
}
