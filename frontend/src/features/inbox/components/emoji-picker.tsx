"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Smile, Sticker, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/lib/use-media";
import { buscarEmojis, CATEGORIAS_DE_EMOJIS } from "../lib/emojis";
import { PanelDeStickers } from "./panel-de-stickers";

/**
 * Selector de emojis para la caja de respuesta: por categoría o buscando una palabra («gracias», «dinero»…). Al responder
 * (no en una nota interna) trae también la pestaña de stickers, como el de WhatsApp.
 *
 * En el escritorio es una ventanita flotante. En el celular se abre debajo de la caja de texto (en la «ranura» que da el
 * compositor), como en WhatsApp: el chat se encoge, la caja de texto sigue a la vista y no tapa nada.
 */
export function EmojiPicker({ alElegir, disabled, stickers, ranura }: { alElegir: (emoji: string) => void; disabled?: boolean; stickers?: { conversationId: string; puedeEnviar: boolean }; ranura?: HTMLElement | null }) {
  const [abierto, setAbierto] = useState(false);
  const [pestana, setPestana] = useState<"emojis" | "stickers">("emojis");
  const [consulta, setConsulta] = useState("");
  const [categoria, setCategoria] = useState(CATEGORIAS_DE_EMOJIS[0]!.id);
  const enCelular = useMediaQuery("(max-width: 639px)");
  const encontrados = buscarEmojis(consulta);
  const buscando = consulta.trim().length > 0;
  const lista = buscando ? encontrados : (CATEGORIAS_DE_EMOJIS.find((c) => c.id === categoria)?.items.map(([e]) => e) ?? []);
  const nombreDelBoton = stickers ? "Emojis y stickers" : "Emojis";
  const panelEnCelular = enCelular && !!ranura;
  // El panel del celular no es una ventanita de Radix: Escape lo cierra, como al otro.
  useEffect(() => {
    if (!panelEnCelular || !abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [panelEnCelular, abierto]);

  const contenido = (
    <>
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
              className={cn("inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-medium transition max-sm:h-9", pestana === id ? "bg-surface text-brand shadow-card" : "text-muted hover:text-foreground")}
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
            className="mb-2 h-8 w-full rounded-lg border border-border bg-surface-2/60 px-2.5 text-[13px] outline-none focus:border-brand/40 max-sm:h-9"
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
                  className={cn("flex-1 rounded-lg px-1.5 py-1 text-[12px] font-medium transition max-sm:h-9", categoria === c.id ? "bg-brand-soft text-brand" : "text-muted hover:bg-surface-2 hover:text-foreground")}
                >
                  {c.corto}
                </button>
              ))}
            </div>
          ) : null}
          <p className="mb-1 px-0.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{buscando ? "Resultados" : (CATEGORIAS_DE_EMOJIS.find((c) => c.id === categoria)?.nombre ?? "")}</p>
          <div className="scroll-thin grid max-h-48 grid-cols-8 gap-0.5 overflow-x-hidden overflow-y-auto max-sm:max-h-[32vh]" role="listbox" aria-label="Emojis">
            {lista.map((emoji, i) => (
              <button key={`${i}-${emoji}`} type="button" role="option" aria-selected={false} onClick={() => alElegir(emoji)} className="grid h-9 w-full place-items-center rounded-lg text-xl transition hover:bg-surface-2 max-sm:h-10 max-sm:text-2xl">
                {emoji}
              </button>
            ))}
            {!lista.length ? <p className="col-span-8 py-4 text-center text-[13px] text-muted">No hay emojis para esa búsqueda</p> : null}
          </div>
        </>
      )}
    </>
  );

  const disparador = (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={nombreDelBoton}
      title={nombreDelBoton}
      disabled={disabled}
      {...(enCelular && ranura ? { "aria-expanded": abierto, onClick: () => setAbierto((a) => !a) } : {})}
    >
      <Smile />
    </Button>
  );

  if (enCelular && ranura) {
    return (
      <>
        {disparador}
        {abierto
          ? createPortal(
              <div role="region" aria-label={nombreDelBoton} className="border-t border-border bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                <div className="mb-1 flex justify-end">
                  <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar el panel" className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground">
                    <X className="size-4" />
                  </button>
                </div>
                {contenido}
              </div>,
              ranura,
            )
          : null}
      </>
    );
  }

  return (
    <Popover open={abierto} onOpenChange={setAbierto} align="start" side="top" className="w-[320px]" trigger={disparador}>
      {contenido}
    </Popover>
  );
}
