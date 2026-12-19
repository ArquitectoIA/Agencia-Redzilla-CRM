"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Aviso, Label, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { useBotonWeb, useNumerosBotonWeb } from "../hooks/use-settings";
import { CodigoQr } from "./codigo-qr";

const MENSAJE_INICIAL = "Hola, quiero más información";
const MENSAJE_MAX = 500;

/** «573001234567» → «+573001234567». */
const verNumero = (digitos: string) => `+${digitos}`;

/** Copia al portapapeles; en una página sin https el portapapeles moderno no existe y se usa el método viejo. */
async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    try {
      const t = document.createElement("textarea");
      t.value = texto;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/**
 * E4 · Botón de WhatsApp para la web. El cliente elige uno de sus números, escribe el mensaje con el que le van a escribir
 * y obtiene (1) el código para pegar en su sitio, (2) el enlace y (3) un código QR para descargar o imprimir.
 * El código lo arma y lo escapa el servidor: lleva solo el número y el mensaje.
 */
export function BotonWeb({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <HojaInferior open={open} onOpenChange={(v) => !v && onClose()} title="Botón de WhatsApp para tu web" description="Pon un botón en tu página para que te escriban por WhatsApp con un toque, o imprime el código QR.">
      {/* El contenido se desmonta al cerrar: siempre abre limpio. */}
      {open ? <Contenido /> : null}
    </HojaInferior>
  );
}

function Contenido() {
  const numeros = useNumerosBotonWeb(true);
  const [elegido, setElegido] = useState<string>("");
  const [mensaje, setMensaje] = useState(MENSAJE_INICIAL);
  // El código se pide cuando se deja de escribir: no una vez por letra.
  const [mensajePedido, setMensajePedido] = useState(MENSAJE_INICIAL);
  useEffect(() => {
    const t = setTimeout(() => setMensajePedido(mensaje), 300);
    return () => clearTimeout(t);
  }, [mensaje]);

  const lista = numeros.data ?? [];
  const canal = lista.find((n) => n.id === elegido) ?? lista[0] ?? null;
  const boton = useBotonWeb(canal?.id ?? null, mensajePedido);

  async function copiar() {
    if (!boton.data) return;
    if (await copiarTexto(boton.data.html)) toast.success("Código copiado");
    else toast.error("No se pudo copiar. Toca el código para seleccionarlo y cópialo.");
  }

  return (
    <div className="space-y-5">
      {numeros.isPending ? (
        <div role="status" aria-label="Cargando tus números" className="space-y-2">
          <Skeleton className="h-11 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
      ) : numeros.isError ? (
        <Aviso>No pudimos cargar tus números. {numeros.error.message}</Aviso>
      ) : !lista.length ? (
        <Aviso tone="warning">
          Todavía no tienes un número de WhatsApp conectado con su número guardado, y el botón necesita uno para saber a dónde llevar a tus clientes. Conéctalo en «Conectar WhatsApp»; si ya lo conectaste, pídele a quien administra Redzy que guarde el número, o escríbenos y te ayudamos.
        </Aviso>
      ) : (
        <>
          <section aria-label="Datos del botón" className="space-y-4">
            <div>
              <Label htmlFor="boton-numero">Número que va a recibir los mensajes</Label>
              <Select id="boton-numero" className="min-h-11" value={canal?.id ?? ""} onChange={(e) => setElegido(e.target.value)} aria-describedby="boton-numero-ayuda">
                {lista.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.nombre} · {verNumero(n.numero)}
                  </option>
                ))}
              </Select>
              <p id="boton-numero-ayuda" className="mt-1 text-xs text-muted">
                {lista.length > 1 ? "Elige a cuál de tus números le van a escribir." : "Es el único número que tienes conectado."}
              </p>
            </div>
            <div>
              <Label htmlFor="boton-mensaje">Mensaje con el que te escriben</Label>
              <Textarea id="boton-mensaje" className="min-h-24 text-base sm:text-sm" inputMode="text" maxLength={MENSAJE_MAX} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
              <p className="mt-1 text-xs text-muted">Ya viene escrito en el chat de tu cliente; solo le queda enviarlo. Puedes dejarlo vacío.</p>
            </div>
          </section>

          <section aria-label="Cómo se verá" className="space-y-2">
            <h3 className="font-display text-base font-bold">Así se ve</h3>
            <div className="grid place-items-center rounded-xl bg-white p-4">
              {/* Una vista previa fiel: el mismo código que se copia, dentro de una página en blanco. */}
              {boton.data ? <div data-testid="vista-previa" dangerouslySetInnerHTML={{ __html: boton.data.html }} onClick={(e) => e.preventDefault()} /> : <Skeleton className="h-11 w-56 rounded-full" />}
            </div>
          </section>

          {boton.isError ? <Aviso>No pudimos preparar el código. {boton.error.message}</Aviso> : null}

          {boton.data ? (
            <>
              <section aria-label="Código para tu sitio" className="space-y-2">
                <h3 className="font-display text-base font-bold">Código para tu sitio</h3>
                <p className="text-[13px] text-muted">Cópialo y pégalo en tu página donde quieras que aparezca el botón (en un bloque de «HTML personalizado»).</p>
                <textarea readOnly aria-label="Código del botón" data-testid="codigo-del-boton" rows={5} value={boton.data.html} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-border-input bg-surface-2 px-3 py-2 font-mono text-base break-all sm:text-xs" />
                <Button type="button" variant="primary" className="min-h-11 w-full" onClick={copiar}>
                  <Copy /> Copiar código
                </Button>
              </section>

              <section aria-label="Código QR" className="space-y-2 border-t border-border pt-4">
                <h3 className="font-display text-base font-bold">Código QR</h3>
                <p className="text-[13px] text-muted">Descárgalo para ponerlo en tu local, una tarjeta o un afiche. Quien lo escanee abre tu chat con el mensaje ya escrito.</p>
                <CodigoQr enlace={boton.data.enlace} alt="Código QR de tu botón de WhatsApp" archivo="qr-boton-whatsapp.png" />
                <a data-testid="enlace-de-prueba" href={boton.data.enlace} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium text-foreground hover:bg-surface-2">
                  <MessageCircle className="size-4" aria-hidden /> Probar el botón
                </a>
              </section>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
