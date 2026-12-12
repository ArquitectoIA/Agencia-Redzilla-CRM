"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Fingerprint, Phone } from "lucide-react";
import { toast } from "sonner";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { abreviarId, datosDelCliente, telefonoParaCopiar } from "../lib/datos-del-cliente";
import type { ChannelType } from "../types";

/** Un dato del cliente en una pastilla de color: se copia con un toque y por un momento muestra el ✓. */
function Chip({ etiqueta, icono, texto, completo, copia, tono, encoge }: { etiqueta: string; icono?: ReactNode; texto: string; completo: string; copia: string; tono: string; encoge?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (temporizador.current && clearTimeout(temporizador.current)), []);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(copia);
    } catch {
      toast.error("No se pudo copiar. Cópialo a mano.");
      return;
    }
    toast.success(`${etiqueta} copiado`);
    setCopiado(true);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setCopiado(false), 1600);
  }
  return (
    <button
      type="button"
      onClick={copiar}
      title={`${etiqueta}: ${completo} · toca para copiar`}
      aria-label={`${texto}, copiar ${etiqueta.toLowerCase()}`}
      className={cn("group inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[12px] font-semibold tabular-nums transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand", encoge ? "min-w-0 shrink max-sm:shrink-0" : "shrink-0", tono)}
    >
      {icono ? <span aria-hidden className="[&_svg]:size-3.5">{icono}</span> : null}
      <span className={encoge ? "min-w-0 truncate" : undefined}>{texto}</span>
      <span aria-hidden className="ml-0.5 shrink-0 opacity-50 transition group-hover:opacity-100 [&_svg]:size-3">{copiado ? <Check /> : <Copy />}</span>
    </button>
  );
}

/**
 * Debajo del nombre del chat, en pastillas de color: el teléfono, el ID y el usuario del cliente (el canal va junto al nombre).
 * Lo que el cliente no tiene no se muestra. Si no caben, el usuario (la última pastilla) se acorta con «…» en vez de cortarse a medias; el resto se desliza de lado.
 */
export function DatosDelCliente({ identificadores, canal, soloTelefono = false, envuelve = false }: { identificadores: readonly { type: string; value: string }[]; canal: ChannelType; soloTelefono?: boolean; envuelve?: boolean }) {
  const { telefono, id, usuario } = datosDelCliente(identificadores, canal);
  if (!telefono && !(!soloTelefono && (id || usuario))) return null;
  return (
    // El relleno con margen negativo deja sitio para el aro de foco (el desplazamiento lateral recorta lo que sobresale).
    <div data-testid="datos-del-cliente" className={cn("-mx-1 -mt-0.5 -mb-1 flex items-center gap-1.5 px-1 py-1", envuelve ? "flex-wrap" : "overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden")}>
      {telefono ? (
        <Chip key={telefono} etiqueta="Teléfono" icono={<Phone />} texto={formatPhone(telefono)} completo={formatPhone(telefono)} copia={telefonoParaCopiar(telefono)} tono="bg-success/12 text-success" />
      ) : null}
      {id && !soloTelefono ? <Chip key={id} etiqueta="ID" icono={<Fingerprint />} texto={abreviarId(id)} completo={id} copia={id} tono="bg-info/12 text-info" /> : null}
      {usuario && !soloTelefono ? <Chip key={usuario} etiqueta="Usuario" icono={null} encoge texto={`@${usuario}`} completo={`@${usuario}`} copia={`@${usuario}`} tono="bg-violet-500/12 text-violet-700 dark:text-violet-300" /> : null}
    </div>
  );
}
