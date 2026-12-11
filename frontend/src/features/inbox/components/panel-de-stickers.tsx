"use client";

import { useRef } from "react";
import { FileWarning, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/lib/use-media";
import { useBorrarSticker, useEnviarSticker, useMiniaturaDeSticker, useStickers, useSubirSticker } from "../hooks/use-inbox";
import { puedeBorrarDeBiblioteca } from "../lib/biblioteca";
import { AYUDA_STICKERS, normalizarSticker, revisarSticker, type StickerDeCuenta } from "../lib/stickers";

function Miniatura({ sticker, puedeEnviar, puedeBorrar, enviando, onEnviar, onBorrar }: { sticker: StickerDeCuenta; puedeEnviar: boolean; puedeBorrar: boolean; enviando: boolean; onEnviar: () => void; onBorrar: () => void }) {
  const { data: src, isPending, isError } = useMiniaturaDeSticker(sticker.id);
  const nombre = sticker.fileName ?? "sticker";
  return (
    <div className="group/sticker relative">
      <button
        type="button"
        onClick={onEnviar}
        disabled={!puedeEnviar || enviando}
        aria-label={`Enviar el sticker ${nombre}`}
        title={puedeEnviar ? `Enviar ${nombre}` : "Ahora no se puede enviar a este chat"}
        className="grid aspect-square w-full place-items-center rounded-xl bg-surface-2/60 p-1 transition hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? (
          <Skeleton className="size-full rounded-lg" />
        ) : isError || !src ? (
          <FileWarning className="size-6 text-muted" aria-label="No se pudo cargar" />
        ) : (
          // Dirección de datos del propio navegador: next/image no aplica.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={nombre} className="size-full object-contain" />
        )}
      </button>
      {puedeBorrar ? (
        <button
          type="button"
          aria-label={`Borrar el sticker ${nombre}`}
          onClick={onBorrar}
          className="absolute -top-1 -right-1 inline-flex size-5 items-center justify-center rounded-full border border-border bg-surface text-muted opacity-0 shadow-card transition group-hover/sticker:opacity-100 hover:text-foreground focus-visible:opacity-100 [@media(hover:none)]:opacity-80"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Pestaña de stickers del selector de emojis. Los stickers son archivos propios del equipo (WhatsApp no deja usar su panel):
 * se suben una vez y se reusan. La ayuda de arriba deja claro que deben ser WebP.
 */
export function PanelDeStickers({ conversationId, puedeEnviar, alEnviar }: { conversationId: string; puedeEnviar: boolean; alEnviar: () => void }) {
  const rol = useActiveAccount()?.role;
  const anchoGrande = useMediaQuery("(min-width: 640px)");
  const { data, isPending, isError } = useStickers(true);
  const subir = useSubirSticker();
  const borrar = useBorrarSticker();
  const enviar = useEnviarSticker(conversationId);
  const selector = useRef<HTMLInputElement>(null);
  // Un identificador por sticker mientras no se complete el envío: un reintento no lo manda dos veces.
  const intentos = useRef(new Map<string, string>());

  async function mandar(id: string) {
    const clientId = intentos.current.get(id) ?? crypto.randomUUID();
    intentos.current.set(id, clientId);
    try {
      await enviar.mutateAsync({ stickerId: id, clientId });
      intentos.current.delete(id);
      alEnviar();
    } catch (e) {
      if (e instanceof ApiError && e.code === "WINDOW_CLOSED") toast.error("La ventana de 24 h cerró", { description: "Envía una plantilla aprobada para retomar la conversación." });
      else toast.error((e as Error).message);
    }
  }

  async function guardar(elegido: File | undefined) {
    if (!elegido) return;
    const file = normalizarSticker(elegido);
    const revision = revisarSticker(file);
    if (!revision.ok) return void toast.error(revision.motivo);
    try {
      await subir.mutateAsync(file);
      toast.success("Sticker guardado");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const puedeBorrar = puedeBorrarDeBiblioteca(rol);

  return (
    <div data-testid="panel-de-stickers">
      {/* En el celular la ayuda va plegada para dejar sitio a los stickers; en pantallas grandes se ve siempre. */}
      <details open={anchoGrande} className="mb-2 rounded-lg border border-brand/25 bg-brand-soft/60 px-2.5 py-2 text-[12px] leading-snug" data-testid="ayuda-stickers">
        <summary tabIndex={anchoGrande ? -1 : 0} className="cursor-pointer font-semibold text-brand sm:pointer-events-none">{AYUDA_STICKERS.titulo}</summary>
        <p className="mt-0.5 text-foreground/80">{AYUDA_STICKERS.detalle}</p>
        <p className="text-muted">{AYUDA_STICKERS.conversion}</p>
      </details>
      <input
        ref={selector}
        type="file"
        accept="image/webp,.webp"
        className="hidden"
        aria-label="Elegir un sticker WebP"
        tabIndex={-1}
        onChange={(e) => {
          void guardar(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {isPending ? (
        <div className="grid grid-cols-4 gap-1.5">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="aspect-square w-full rounded-xl" />
          ))}
        </div>
      ) : isError ? (
        <p role="alert" className="py-4 text-center text-[13px] text-muted">No se pudieron cargar los stickers. Intenta de nuevo.</p>
      ) : (
        <div className="scroll-thin grid max-h-48 grid-cols-4 gap-1.5 max-sm:max-h-[34vh] max-sm:gap-2 overflow-x-hidden overflow-y-auto p-0.5" data-testid="stickers-lista">
          <button
            type="button"
            onClick={() => selector.current?.click()}
            disabled={subir.isPending || rol === "VIEWER"}
            aria-label="Subir un sticker WebP"
            className={cn("grid aspect-square w-full place-items-center rounded-xl border border-dashed border-border text-muted transition hover:border-brand/50 hover:text-brand disabled:opacity-50", subir.isPending && "animate-pulse")}
          >
            <span className="flex flex-col items-center gap-0.5 text-[11px] font-medium">
              <Plus className="size-5" />
              {subir.isPending ? "Subiendo…" : "Subir .webp"}
            </span>
          </button>
          {data.map((s) => (
            <Miniatura key={s.id} sticker={s} puedeEnviar={puedeEnviar} puedeBorrar={puedeBorrar} enviando={enviar.isPending} onEnviar={() => void mandar(s.id)} onBorrar={() => borrar.mutate(s.id, { onError: (e) => toast.error(e.message) })} />
          ))}
          {!data.length ? (
            <p className="col-span-3 self-center px-1 text-[12px] text-muted" data-testid="stickers-vacio">
              Aún no hay stickers. Sube el primero con el botón «Subir .webp».
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
