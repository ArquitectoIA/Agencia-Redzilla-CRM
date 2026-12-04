"use client";

import { useRef } from "react";
import { FileText, Film, Music, Image as ImageIcon, SendHorizontal, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Skeleton } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ApiError } from "@/lib/api/client";
import { useBiblioteca, useBorrarDeBiblioteca, useEnviarDeBiblioteca, useSubirABiblioteca } from "../hooks/use-inbox";
import { GRUPOS_DE_ADJUNTO, normalizarArchivo, revisarArchivo, tamanoLegible, type ClaseDeArchivo } from "../lib/archivos";
import { admiteTextoDePie, nombreDeClase, nombreParaMostrar, puedeBorrarDeBiblioteca } from "../lib/biblioteca";

const ICONO: Record<ClaseDeArchivo, typeof FileText> = { IMAGE: ImageIcon, AUDIO: Music, VIDEO: Film, DOCUMENT: FileText };

/** Largo máximo del texto que acompaña a un archivo en WhatsApp. */
const MAX_PIE = 1024;

/**
 * Los archivos guardados de la cuenta: se envían a la conversación sin volver a subirlos. El texto de la caja de
 * respuesta acompaña al archivo (salvo en un audio, que no admite texto).
 */
export function BibliotecaDeArchivos({
  conversationId,
  open,
  onOpenChange,
  texto,
  puedeEnviar,
  onEnviado,
}: {
  conversationId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  texto: string;
  puedeEnviar: boolean;
  /** `conPie`: el texto de la caja viajó con el archivo y se puede vaciar. */
  onEnviado: (conPie: boolean) => void;
}) {
  const rol = useActiveAccount()?.role;
  const { data, isPending, isError } = useBiblioteca(open);
  const subir = useSubirABiblioteca();
  const borrar = useBorrarDeBiblioteca();
  const enviar = useEnviarDeBiblioteca(conversationId);
  const selector = useRef<HTMLInputElement>(null);
  // Un identificador por archivo mientras no se complete el envío: un reintento no manda el archivo dos veces.
  const intentos = useRef(new Map<string, string>());

  async function mandar(id: string, clase: ClaseDeArchivo) {
    const pie = admiteTextoDePie(clase) ? texto.trim() : "";
    if (pie.length > MAX_PIE) return void toast.error(`El texto que acompaña al archivo pasa de ${MAX_PIE} letras`);
    const clientId = intentos.current.get(id) ?? crypto.randomUUID();
    intentos.current.set(id, clientId);
    try {
      await enviar.mutateAsync({ fileId: id, caption: pie || undefined, clientId });
      intentos.current.delete(id);
      onEnviado(Boolean(pie));
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "WINDOW_CLOSED") toast.error("La ventana de 24 h cerró", { description: "Envía una plantilla aprobada para retomar la conversación." });
      else toast.error((e as Error).message);
    }
  }

  async function guardar(elegido: File | undefined) {
    if (!elegido) return;
    const file = normalizarArchivo(elegido);
    const revision = revisarArchivo(file);
    if (!revision.ok) return void toast.error(revision.motivo);
    if (revision.clase !== "DOCUMENT") return void toast.error("La biblioteca es solo para documentos (PDF, Word, Excel, texto). Las fotos, videos y audios se envían desde el clip del chat.");
    try {
      await subir.mutateAsync(file);
      toast.success("Archivo guardado en la biblioteca");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const puedeBorrar = puedeBorrarDeBiblioteca(rol);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Biblioteca de archivos" description="Documentos guardados para reusar (PDF, listas de precios, catálogos). Los que envías en un chat se guardan aquí solos.">
      <div className="space-y-3">
        <input
          ref={selector}
          type="file"
          accept={GRUPOS_DE_ADJUNTO.DOCUMENTO.accept}
          className="hidden"
          aria-label="Elegir un archivo para guardar"
          tabIndex={-1}
          onChange={(e) => {
            void guardar(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button size="sm" variant="secondary" onClick={() => selector.current?.click()} loading={subir.isPending}>
          {!subir.isPending ? <Upload /> : null} Guardar un documento nuevo
        </Button>
        {isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <p role="alert" className="text-[13px] text-muted">No se pudo cargar la biblioteca. Intenta de nuevo.</p>
        ) : !data.length ? (
          <p className="rounded-lg bg-surface-2 px-3 py-4 text-center text-[13px] text-muted" data-testid="biblioteca-vacia">Aún no hay documentos guardados.</p>
        ) : (
          <ul className="space-y-1.5" data-testid="biblioteca-lista">
            {data.map((a) => {
              const Icono = ICONO[a.kind];
              return (
                <li key={a.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted">
                    <Icono className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{nombreParaMostrar(a)}</p>
                    <p className="text-[11.5px] text-muted">
                      {nombreDeClase(a.kind)}
                      {a.sizeBytes ? ` · ${tamanoLegible(a.sizeBytes)}` : ""} · {new Date(a.createdAt).toLocaleDateString("es")}
                    </p>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => void mandar(a.id, a.kind)} disabled={!puedeEnviar || enviar.isPending} aria-label={`Enviar ${nombreParaMostrar(a)}`}>
                    <SendHorizontal /> <span className="hidden sm:inline">Enviar</span>
                  </Button>
                  {puedeBorrar ? (
                    <button
                      type="button"
                      aria-label={`Borrar ${nombreParaMostrar(a)} de la biblioteca`}
                      disabled={borrar.isPending}
                      onClick={() => borrar.mutate(a.id, { onError: (e) => toast.error(e.message) })}
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
