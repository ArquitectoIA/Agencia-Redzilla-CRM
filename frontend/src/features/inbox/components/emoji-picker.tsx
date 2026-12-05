"use client";

import { useState } from "react";
import { Smile, Sticker } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { buscarEmojis, CATEGORIAS_DE_EMOJIS } from "../lib/emojis";
import { PanelDeStickers } from "./panel-de-stickers";

/**
 * Selector de emojis para la caja de respuesta: por categoría o buscando una palabra («gracias», «dinero»…). Al responder
 * (no en una nota interna) trae también la pestaña de stickers, como el de WhatsApp.
 */
export function EmojiPicker({ alElegir, disabled, stickers }: { alElegir: (emoji: string) => void; disabled?: boolean; stickers?: { conversationId: string; puedeEnviar: boolean } }) {
  const [abierto, setAbierto] = useState(false);
  const [pestana, setPestana] = useState<"emojis" | "stickers">("emojis");
  const [consulta, setConsulta] = useState("");
  const [categoria, setCategoria] = useState(CATEGORIAS_DE_EMOJIS[0]!.id);
  const encontrados = buscarEmojis(consulta);
  const buscando = consulta.trim().length > 0;
  const lista = buscando ? encontrados : (CATEGORIAS_DE_EMOJIS.find((c) => c.id === categoria)?.items.map(([e]) => e) ?? []);

  return (
    <Popover
      open={abierto}
      onOpenChange={setAbierto}
      align="start"
      side="top"
      className="w-[320px]"
      trigger={
        <Button type="button" size="icon-sm" variant="ghost" aria-label={stickers ? "Emojis y stickers" : "Emojis"} title={stickers ? "Emojis y stickers" : "Emojis"} disabled={disabled}>
          <Smile />
        </Button>
      }
    >
      {stickers ? (
        <div className="mb-2 flex gap-1 rounded-xl bg-surface-2/70 p-1" role="tablist" aria-label="Qué enviar">
          {(
            [
              ["emojis", "Emojis", Smile],
              ["stickers", "Stickers", Sticker],
            ] as const
          ).map(([id, nombre, Icono]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={pestana === id}
              onClick={() => setPestana(id)}
              className={cn("inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-medium transition", pestana === id ? "bg-surface text-brand shadow-card" : "text-muted hover:text-foreground")}
            >
              <Icono className="size-4" /> {nombre}
            </button>
          ))}
        </div>
      ) : null}
      {stickers && pestana === "stickers" ? (
        <PanelDeStickers
          conversationId={stickers.conversationId}
          puedeEnviar={stickers.puedeEnviar}
          alEnviar={() => {
            setAbierto(false);
            setPestana("emojis");
          }}
        />
      ) : (
      <>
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
              className={cn(
                "flex-1 rounded-lg px-1.5 py-1 text-[12px] font-medium transition",
                categoria === c.id ? "bg-brand-soft text-brand" : "text-muted hover:bg-surface-2 hover:text-foreground",
              )}
            >
              {c.corto}
            </button>
          ))}
        </div>
      ) : null}
      <p className="mb-1 px-0.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{buscando ? "Resultados" : (CATEGORIAS_DE_EMOJIS.find((c) => c.id === categoria)?.nombre ?? "")}</p>
      <div className="scroll-thin grid max-h-48 grid-cols-8 gap-0.5 overflow-x-hidden overflow-y-auto" role="listbox" aria-label="Emojis">
        {lista.map((emoji) => (
          <button key={emoji} type="button" role="option" aria-selected={false} onClick={() => alElegir(emoji)} className="grid h-9 w-full place-items-center rounded-lg text-xl transition hover:bg-surface-2">
            {emoji}
          </button>
        ))}
        {!lista.length ? <p className="col-span-8 py-4 text-center text-[13px] text-muted">No hay emojis para esa búsqueda</p> : null}
      </div>
      </>
      )}
    </Popover>
  );
}
