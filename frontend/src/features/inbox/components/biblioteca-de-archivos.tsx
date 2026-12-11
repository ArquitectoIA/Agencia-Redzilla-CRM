"use client";

import { useRef, useState } from "react";
import { Check, FileText, Film, Image as ImageIcon, Music, Search, SendHorizontal, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Skeleton } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { useBiblioteca, useBorrarDeBiblioteca, useEnviarDeBiblioteca, useMiniaturaDeBiblioteca, useSubirABiblioteca } from "../hooks/use-inbox";
import { ACEPTA_ARCHIVOS, normalizarArchivo, revisarArchivo, tamanoLegible, type ClaseDeArchivo } from "../lib/archivos";
import {
  admiteTextoDePie,
  filtrarBiblioteca,
  MAX_ENVIO_JUNTO,
  nombreDeClase,
  nombreParaMostrar,
  posicionDelPie,
  puedeBorrarDeBiblioteca,
  type ArchivoDeBiblioteca,
  type FiltroDeBiblioteca,
} from "../lib/biblioteca";

const ICONO: Record<ClaseDeArchivo, typeof FileText> = { IMAGE: ImageIcon, AUDIO: Music, VIDEO: Film, DOCUMENT: FileText };
/** Un color por tipo, el mismo que el del menú del clip. */
const COLOR: Record<ClaseDeArchivo, string> = {
  IMAGE: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  VIDEO: "bg-pink-500/15 text-pink-600 dark:text-pink-400",
  AUDIO: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  DOCUMENT: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
};
const FILTROS: { valor: FiltroDeBiblioteca; nombre: string }[] = [
  { valor: "TODOS", nombre: "Todos" },
  { valor: "IMAGE", nombre: "Fotos" },
  { valor: "VIDEO", nombre: "Videos" },
  { valor: "AUDIO", nombre: "Audios" },
  { valor: "DOCUMENT", nombre: "Documentos" },
];

/** Largo máximo del texto que acompaña a un archivo en WhatsApp. */
const MAX_PIE = 1024;

/** El cuadrito de cada archivo: su foto si es una imagen y, si no, un icono de color según el tipo. */
function Miniatura({ archivo }: { archivo: ArchivoDeBiblioteca }) {
  const Icono = ICONO[archivo.kind];
  const foto = useMiniaturaDeBiblioteca(archivo.id, archivo.kind === "IMAGE");
  if (archivo.kind === "IMAGE" && foto.data) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={foto.data} alt="" className="size-12 shrink-0 rounded-lg border border-border object-cover" />;
  }
  return (
    <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-lg", COLOR[archivo.kind])}>
      <Icono className="size-5" />
    </span>
  );
}

/**
 * Los archivos guardados de la cuenta (fotos, videos, audios y documentos): se suben arrastrándolos o con un clic, se eligen
 * uno o varios y se envían a la conversación sin volver a subirlos. El texto de la caja de respuesta acompaña al primer
 * archivo que admite texto (un audio no lo admite).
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
  /** `conPie`: el texto de la caja viajó con un archivo y se puede vaciar. */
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
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroDeBiblioteca>("TODOS");
  const [arrastrando, setArrastrando] = useState(false);
  const [subiendo, setSubiendo] = useState<{ hecho: number; total: number } | null>(null);
  const [enviando, setEnviando] = useState<{ hecho: number; total: number } | null>(null);

  // Cada vez que se cierra, la próxima apertura empieza limpia: sin nada elegido ni filtros.
  const cambiarApertura = (v: boolean) => {
    if (!v) {
      setElegidos([]);
      setBusqueda("");
      setFiltro("TODOS");
      setArrastrando(false);
    }
    onOpenChange(v);
  };

  const archivos = data ?? [];
  // Si algo elegido ya no está en la lista (otra persona lo borró), se descarta solo.
  const idsVigentes = new Set(archivos.map((a) => a.id));
  const elegidosVigentes = elegidos.filter((id) => idsVigentes.has(id));
  const visibles = filtrarBiblioteca(archivos, busqueda, filtro);
  const puedeBorrar = puedeBorrarDeBiblioteca(rol);
  const ocupado = enviando !== null;

  function alternar(id: string) {
    setElegidos((actual) => {
      if (actual.includes(id)) return actual.filter((x) => x !== id);
      if (actual.length >= MAX_ENVIO_JUNTO) {
        toast.error(`Puedes enviar hasta ${MAX_ENVIO_JUNTO} archivos a la vez`);
        return actual;
      }
      return [...actual, id];
    });
  }

  /** Manda los elegidos en el orden de la lista. Si uno falla se detiene y los que faltan siguen elegidos. */
  async function mandarElegidos() {
    const lista = archivos.filter((a) => elegidosVigentes.includes(a.id));
    if (!lista.length) return;
    const dePie = posicionDelPie(lista.map((a) => a.kind));
    const pie = dePie >= 0 ? texto.trim() : "";
    if (pie.length > MAX_PIE) return void toast.error(`El texto que acompaña al archivo pasa de ${MAX_PIE} letras`);
    let enviados = 0;
    let usoElPie = false;
    setEnviando({ hecho: 0, total: lista.length });
    try {
      for (const [i, a] of lista.entries()) {
        const conPie = i === dePie && Boolean(pie) && admiteTextoDePie(a.kind);
        const clientId = intentos.current.get(a.id) ?? crypto.randomUUID();
        intentos.current.set(a.id, clientId);
        await enviar.mutateAsync({ fileId: a.id, caption: conPie ? pie : undefined, clientId });
        intentos.current.delete(a.id);
        enviados++;
        if (conPie) usoElPie = true;
        setElegidos((actual) => actual.filter((x) => x !== a.id));
        setEnviando({ hecho: enviados, total: lista.length });
      }
      onEnviado(usoElPie);
      toast.success(enviados === 1 ? "Archivo enviado" : `${enviados} archivos enviados`);
      cambiarApertura(false);
    } catch (e) {
      if (usoElPie) onEnviado(true);
      const restantes = lista.length - enviados;
      const dicho = enviados ? ` Se enviaron ${enviados} y faltan ${restantes}.` : "";
      if (e instanceof ApiError && e.code === "WINDOW_CLOSED") toast.error("La ventana de 24 h cerró", { description: `Envía una plantilla aprobada para retomar la conversación.${dicho}` });
      else toast.error((e as Error).message + dicho);
    } finally {
      setEnviando(null);
    }
  }

  /** Guarda en la biblioteca todos los archivos soltados o elegidos: los que no se pueden enviar por WhatsApp se avisan uno a uno. */
  async function guardar(lista: File[]) {
    if (!lista.length) return;
    let hechos = 0;
    setSubiendo({ hecho: 0, total: lista.length });
    for (const original of lista) {
      const file = normalizarArchivo(original);
      const revision = revisarArchivo(file);
      if (!revision.ok) {
        toast.error(revision.motivo);
      } else {
        try {
          await subir.mutateAsync(file);
          hechos++;
        } catch (e) {
          toast.error(`«${file.name}»: ${(e as Error).message}`);
        }
      }
      setSubiendo((s) => (s ? { ...s, hecho: s.hecho + 1 } : s));
    }
    setSubiendo(null);
    if (hechos) toast.success(hechos === 1 ? "Archivo guardado en la biblioteca" : `${hechos} archivos guardados en la biblioteca`);
  }

  const esDeArchivos = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  return (
    <Dialog
      open={open}
      onOpenChange={cambiarApertura}
      className="max-w-2xl"
      title="Biblioteca de archivos"
      description="Guarda aquí tus fotos, videos, audios y documentos para reusarlos. Elige uno o varios y envíalos juntos; los documentos que envías en un chat se guardan aquí solos."
      footer={
        <div className="flex w-full items-center gap-3">
          <p className="mr-auto text-[13px] text-muted" aria-live="polite">
            {enviando ? `Enviando ${Math.min(enviando.hecho + 1, enviando.total)} de ${enviando.total}…` : elegidosVigentes.length ? `${elegidosVigentes.length} ${elegidosVigentes.length === 1 ? "elegido" : "elegidos"}` : "Elige los archivos que quieres enviar"}
          </p>
          <Button variant="ghost" onClick={() => cambiarApertura(false)} disabled={ocupado}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void mandarElegidos()} disabled={!puedeEnviar || !elegidosVigentes.length || ocupado} loading={ocupado}>
            {!ocupado ? <SendHorizontal /> : null} {elegidosVigentes.length > 1 ? `Enviar (${elegidosVigentes.length})` : "Enviar"}
          </Button>
        </div>
      }
    >
      <div
        className="space-y-3"
        onDragOver={(e) => {
          if (!esDeArchivos(e)) return;
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastrando(false);
        }}
        onDrop={(e) => {
          if (!esDeArchivos(e)) return;
          e.preventDefault();
          setArrastrando(false);
          void guardar(Array.from(e.dataTransfer.files));
        }}
      >
        <input
          ref={selector}
          type="file"
          multiple
          accept={ACEPTA_ARCHIVOS}
          className="hidden"
          aria-label="Elegir archivos para guardar"
          tabIndex={-1}
          onChange={(e) => {
            void guardar(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => selector.current?.click()}
          disabled={subiendo !== null}
          data-testid="biblioteca-zona"
          className={cn(
            "flex w-full cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed px-4 py-5 text-center transition max-sm:py-3",
            arrastrando ? "border-brand bg-brand-soft" : "border-border bg-surface-2/60 hover:border-brand/50 hover:bg-brand-soft/50",
          )}
        >
          <span className={cn("grid size-11 place-items-center rounded-full", arrastrando ? "bg-brand text-brand-foreground" : "bg-brand-soft text-brand")}>
            <UploadCloud className="size-6" />
          </span>
          <span className="text-[14px] font-semibold">
            {subiendo ? `Subiendo ${Math.min(subiendo.hecho + 1, subiendo.total)} de ${subiendo.total}…` : arrastrando ? "Suéltalos aquí para guardarlos" : <><span className="max-sm:hidden">Arrastra tus archivos aquí o haz clic para elegirlos</span><span className="sm:hidden">Toca para elegir archivos</span></>}
          </span>
          <span className="hidden text-[12px] text-muted sm:block">Fotos JPG o PNG, videos MP4, audios y documentos (PDF, Word, Excel, texto)</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-40 flex-1">
            <span className="sr-only">Buscar en la biblioteca</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre"
              className="h-9 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-sm outline-none placeholder:text-muted focus:border-brand/50 focus:ring-4 focus:ring-ring/30"
            />
          </label>
          <div role="group" aria-label="Tipo de archivo" className="flex flex-wrap gap-1">
            {FILTROS.map((f) => (
              <button
                key={f.valor}
                type="button"
                aria-pressed={filtro === f.valor}
                onClick={() => setFiltro(f.valor)}
                className={cn("h-8 cursor-pointer rounded-full border px-3 text-[12.5px] font-medium transition", filtro === f.valor ? "border-brand bg-brand-soft text-brand" : "border-border text-muted hover:text-foreground")}
              >
                {f.nombre}
              </button>
            ))}
          </div>
        </div>

        {isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <p role="alert" className="text-[13px] text-muted">No se pudo cargar la biblioteca. Intenta de nuevo.</p>
        ) : !archivos.length ? (
          <p className="rounded-lg bg-surface-2 px-3 py-4 text-center text-[13px] text-muted" data-testid="biblioteca-vacia">Aún no hay archivos guardados. Arrastra algunos arriba para empezar.</p>
        ) : !visibles.length ? (
          <p className="rounded-lg bg-surface-2 px-3 py-4 text-center text-[13px] text-muted" data-testid="biblioteca-sin-resultados">Ningún archivo coincide con lo que buscas.</p>
        ) : (
          <ul className="max-h-[24vh] space-y-1.5 sm:max-h-[42vh] overflow-y-auto pr-1" data-testid="biblioteca-lista">
            {visibles.map((a) => {
              const marcado = elegidosVigentes.includes(a.id);
              const nombre = nombreParaMostrar(a);
              return (
                <li key={a.id} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2 transition", marcado ? "border-brand bg-brand-soft/60" : "border-border hover:bg-surface-2/60")}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={marcado}
                    aria-label={`Elegir ${nombre}`}
                    disabled={ocupado}
                    onClick={() => alternar(a.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                  >
                    <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition", marcado ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2")}>
                      {marcado ? <Check className="size-4" strokeWidth={3} /> : null}
                    </span>
                    <Miniatura archivo={a} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{nombre}</span>
                      <span className="block text-[11.5px] text-muted">
                        {nombreDeClase(a.kind)}
                        {a.sizeBytes ? ` · ${tamanoLegible(a.sizeBytes)}` : ""} · {new Date(a.createdAt).toLocaleDateString("es")}
                      </span>
                    </span>
                  </button>
                  {puedeBorrar ? (
                    <button
                      type="button"
                      aria-label={`Borrar ${nombre} de la biblioteca`}
                      disabled={borrar.isPending || ocupado}
                      onClick={() => borrar.mutate(a.id, { onError: (e) => toast.error(e.message) })}
                      className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-danger"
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
