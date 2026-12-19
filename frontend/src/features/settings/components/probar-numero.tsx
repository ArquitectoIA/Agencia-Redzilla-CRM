"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Copy, Download, LifeBuoy, Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Aviso } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useNumeroSoporte } from "@/features/shell/hooks/use-numero-soporte";
import { enlaceDeAyuda } from "@/features/shell/soporte";
import type { Channel, PruebaIniciada } from "../api/settings.service";
import { useCompartirCanal, useEstadoDePrueba, useIniciarPrueba } from "../hooks/use-settings";

/** Un enlace que se ve y se toca como botón (mínimo 44 px de alto en celular). */
const botonEnlace = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium text-foreground hover:bg-surface-2";

/** «573001234567» → «+573001234567»: el número viene limpio, solo dígitos. */
const verNumero = (digitos: string) => `+${digitos}`;

/**
 * B3 · Comprobar recepción. «Probar mi número» da un «hola» con código para escribirle al número y confirma que llegó;
 * debajo van el enlace de chat y el código QR para compartir. El QR se dibuja aquí mismo: el número no sale a ningún servicio.
 */
export function ProbarNumero({ channel, onClose }: { channel: Channel | null; onClose: () => void }) {
  return (
    <HojaInferior open={!!channel} onOpenChange={(v) => !v && onClose()} title="Probar mi número" description="Comprueba que tu número recibe mensajes y comparte el chat con tus clientes.">
      {/* El contenido se desmonta al cerrar: así la hoja siempre abre en el primer paso. */}
      {channel ? <Contenido channel={channel} onClose={onClose} /> : null}
    </HojaInferior>
  );
}

function Contenido({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const cuenta = useActiveAccount();
  const numeroSoporte = useNumeroSoporte();
  const ayuda = enlaceDeAyuda(cuenta?.name, numeroSoporte);
  const compartir = useCompartirCanal(channel.id);
  const iniciar = useIniciarPrueba();
  const [prueba, setPrueba] = useState<PruebaIniciada | null>(null);
  const estado = useEstadoDePrueba(channel.id, prueba?.texto ?? null);
  const fase = !prueba ? "inicio" : estado.data?.estado === "recibida" ? "recibida" : estado.data?.estado === "vencida" ? "vencida" : "esperando";

  function probar() {
    setPrueba(null);
    iniciar.mutate(channel.id, { onSuccess: setPrueba });
  }

  return (
    <div className="space-y-5">
      <section aria-label="Probar el número" className="space-y-3">
        {fase === "inicio" ? (
          <>
            <p className="text-sm">Escríbele «hola» a tu número desde tu celular. Redzy te dice en segundos si llegó.</p>
            <p className="text-[13px] break-words text-muted">
              {channel.name}
              {channel.displayIdentifier ? ` · ${channel.displayIdentifier.startsWith("+") ? channel.displayIdentifier : verNumero(channel.displayIdentifier.replace(/\D/g, ""))}` : ""}
            </p>
          </>
        ) : null}

        {iniciar.isError ? <Aviso>{iniciar.error.message}</Aviso> : null}

        {fase === "esperando" && prueba ? (
          <div role="status" className="space-y-3 rounded-xl bg-surface-2 p-4 text-center">
            <p className="text-[13px] text-muted">Escribe este mensaje al número</p>
            <p className="font-display text-2xl font-bold break-words">{prueba.texto}</p>
            <a href={prueba.enlace} target="_blank" rel="noopener noreferrer" className={botonEnlace}>
              <MessageCircle className="size-4" aria-hidden /> Abrir WhatsApp con el mensaje listo
            </a>
            <p className="flex items-center justify-center gap-2 text-[13px] text-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Esperando tu mensaje…
            </p>
          </div>
        ) : null}

        {fase === "recibida" ? (
          <div role="status" className="rounded-xl bg-surface-2 p-4 text-center">
            <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden />
            <p className="mt-2 font-display text-lg font-bold">¡Llegó!</p>
            <p className="mt-1 text-sm">Tu número recibe mensajes. Este «hola» de prueba no crea ningún chat ni contacto.</p>
          </div>
        ) : null}

        {fase === "vencida" ? (
          <div className="space-y-3">
            <Aviso tone="warning">No llegó ningún mensaje en {Math.round((prueba?.limiteSegundos ?? 180) / 60)} minutos. Revisa que escribiste «{prueba?.texto}» al número {channel.displayIdentifier ? verNumero(channel.displayIdentifier.replace(/\D/g, "")) : "de este canal"} y que el canal está activo.</Aviso>
            <a href={ayuda} target="_blank" rel="noopener noreferrer" className={botonEnlace}>
              <LifeBuoy className="size-4" aria-hidden /> Escribir al WhatsApp de asistencia
            </a>
          </div>
        ) : null}
      </section>

      <section aria-label="Compartir tu chat" className="space-y-3 border-t border-border pt-4">
        <h3 className="font-display text-base font-bold">Comparte tu chat</h3>
        {compartir.isPending ? <p className="text-[13px] text-muted">Preparando el enlace…</p> : null}
        {compartir.isError ? <Aviso>No pudimos preparar el enlace. {compartir.error.message}</Aviso> : null}
        {compartir.data && !compartir.data.enlace ? (
          <Aviso tone="warning">Este canal no tiene guardado su número, así que todavía no hay enlace ni QR. Pídele a quien administra Redzy que lo guarde, o escríbenos y te ayudamos.</Aviso>
        ) : null}
        {compartir.data?.enlace ? <Compartir enlace={compartir.data.enlace} /> : null}
      </section>

      {/* El botón principal va al final y, en celular, pegado abajo: queda a la mano aunque el contenido se desplace. */}
      <div className="sticky bottom-0 -mx-4 border-t border-border bg-surface px-4 pt-3 pb-1">
        {fase === "recibida" ? (
          <Button type="button" variant="primary" size="lg" className="min-h-11 w-full" onClick={onClose}>
            Listo
          </Button>
        ) : (
          <Button type="button" variant="primary" size="lg" className="min-h-11 w-full" loading={iniciar.isPending} disabled={fase === "esperando"} onClick={probar}>
            {fase === "vencida" ? "Intentar de nuevo" : fase === "esperando" ? "Esperando tu mensaje…" : "Probar mi número"}
          </Button>
        )}
      </div>
    </div>
  );
}

function Compartir({ enlace }: { enlace: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    // La librería se carga solo al abrir esta hoja y dibuja el QR en este navegador: el enlace no viaja a ningún servicio.
    import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(enlace, { width: 480, margin: 2, errorCorrectionLevel: "M" })).then((url) => vigente && setQr(url)).catch(() => vigente && setQr(null));
    return () => {
      vigente = false;
    };
  }, [enlace]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      toast.success("Enlace copiado");
    } catch {
      toast.error("No se pudo copiar. Mantén presionado el enlace para copiarlo.");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted">Quien lo toque desde su celular abre tu chat de WhatsApp.</p>
      <p data-testid="enlace-de-chat" className="rounded-lg bg-surface-2 px-3 py-2 text-sm break-all">
        {enlace}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="secondary" className="min-h-11" onClick={copiar}>
          <Copy /> Copiar enlace
        </Button>
        <a href={enlace} target="_blank" rel="noopener noreferrer" className={botonEnlace}>
          <MessageCircle className="size-4" aria-hidden /> Abrir el chat
        </a>
      </div>
      <div className="flex flex-col items-center gap-3 rounded-xl bg-surface-2 p-4">
        {qr ? (
          // Blanco puro y sin tema: un QR sobre fondo gris o oscuro no se lee.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="Código QR de tu chat de WhatsApp" width={192} height={192} className="size-48 rounded-lg bg-white" />
        ) : (
          <div role="status" aria-label="Dibujando el código QR" className="grid size-48 place-items-center rounded-lg bg-white text-[13px] text-muted">
            Dibujando…
          </div>
        )}
        {qr ? (
          <a href={qr} download="qr-whatsapp.png" className={botonEnlace}>
            <Download className="size-4" aria-hidden /> Descargar QR
          </a>
        ) : null}
      </div>
    </div>
  );
}
