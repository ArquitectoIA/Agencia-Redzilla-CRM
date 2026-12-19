"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

/** Un enlace que se ve y se toca como botón (mínimo 44 px de alto en celular). */
export const botonEnlace = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium text-foreground hover:bg-surface-2";

/**
 * Código QR de un enlace, dibujado en este navegador (el enlace no viaja a ningún servicio) y con su botón «Descargar QR».
 * Es el mismo para «Probar mi número» (B3) y para el botón de la web (E4). La descarga es un PNG: en el celular queda en las fotos.
 */
export function CodigoQr({ enlace, alt, archivo }: { enlace: string; alt: string; archivo: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    // La librería se carga solo al abrir la hoja que la usa.
    import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(enlace, { width: 480, margin: 2, errorCorrectionLevel: "M" })).then((url) => vigente && setQr(url)).catch(() => vigente && setQr(null));
    return () => {
      vigente = false;
    };
  }, [enlace]);

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-surface-2 p-4">
      {qr ? (
        // Blanco puro y sin tema: un QR sobre fondo gris o oscuro no se lee.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt={alt} width={192} height={192} className="size-48 rounded-lg bg-white" />
      ) : (
        <div role="status" aria-label="Dibujando el código QR" className="grid size-48 place-items-center rounded-lg bg-white text-[13px] text-muted">
          Dibujando…
        </div>
      )}
      {qr ? (
        <a href={qr} download={archivo} className={botonEnlace}>
          <Download className="size-4" aria-hidden /> Descargar QR
        </a>
      ) : null}
    </div>
  );
}
