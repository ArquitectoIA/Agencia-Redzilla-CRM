"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Fingerprint, Phone } from "lucide-react";
import { toast } from "sonner";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { abreviarId, datosDelCliente, telefonoParaCopiar } from "../lib/datos-del-cliente";
import type { ChannelType } from "../types";
import { ChannelIcon } from "./channel-icon";

/** Un dato del cliente en una pastilla de color: se copia con un toque y por un momento muestra el ✓. */
function Chip({ etiqueta, icono, texto, completo, copia, tono }: { etiqueta: string; icono?: ReactNode; texto: string; completo: string; copia: string; tono: string }) {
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
      className={cn("group inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-semibold tabular-nums transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand", tono)}
    >
      {icono ? <span aria-hidden className="[&_svg]:size-3.5">{icono}</span> : null}
      {texto}
      <span aria-hidden className="ml-0.5 opacity-50 transition group-hover:opacity-100 [&_svg]:size-3">{copiado ? <Check /> : <Copy />}</span>
    </button>
  );
}

/**
 * Debajo del nombre del chat: el canal (con el nombre de la cuenta al pasar el mouse) y, en pastillas de color,
 * el teléfono y el ID del cliente. Lo que el cliente no tiene no se muestra. Si no caben, la fila se desliza de lado.
 */
export function DatosDelCliente({ identificadores, canal, cuenta }: { identificadores: readonly { type: string; value: string }[]; canal: ChannelType; cuenta: string }) {
  const { telefono, id, usuario } = datosDelCliente(identificadores, canal);
  return (
    // El relleno con margen negativo deja sitio para el aro de foco (el desplazamiento lateral recorta lo que sobresale).
    <div data-testid="datos-del-cliente" className="-mx-1 -mt-0.5 -mb-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <span data-testid="cuenta-del-chat" role="img" title={cuenta} aria-label={cuenta} className="grid size-[22px] shrink-0 place-items-center rounded-full bg-surface-2">
        <ChannelIcon type={canal} className="size-3.5" />
      </span>
      {telefono ? (
        <Chip key={telefono} etiqueta="Teléfono" icono={<Phone />} texto={formatPhone(telefono)} completo={formatPhone(telefono)} copia={telefonoParaCopiar(telefono)} tono="bg-success/12 text-success" />
      ) : null}
      {id ? <Chip key={id} etiqueta="ID" icono={<Fingerprint />} texto={`ID ${abreviarId(id)}`} completo={id} copia={id} tono="bg-info/12 text-info" /> : null}
      {usuario ? <Chip key={usuario} etiqueta="Usuario" icono={null} texto={`@${usuario}`} completo={`@${usuario}`} copia={`@${usuario}`} tono="bg-violet-500/12 text-violet-700 dark:text-violet-300" /> : null}
    </div>
  );
}
