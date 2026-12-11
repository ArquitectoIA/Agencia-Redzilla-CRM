"use client";

import { useEffect, useRef, useState } from "react";
import { TagChip } from "@/components/ui/primitives";
import type { Person } from "../types";

type Etiqueta = Person["tags"][number];

/**
 * Las etiquetas de la hoja de vida con movimiento (animación 3): la que se agrega entra con un pequeño rebote y la que se quita
 * se encoge antes de desaparecer. Las que ya estaban al abrir no se mueven.
 */
export function EtiquetasAnimadas({ tags }: { tags: Etiqueta[] }) {
  const [alAbrir] = useState(() => new Set(tags.map((t) => t.tag.id)));
  const previas = useRef(tags);
  const [saliendo, setSaliendo] = useState<Etiqueta[]>([]);
  useEffect(() => {
    const ahora = new Set(tags.map((t) => t.tag.id));
    const idas = previas.current.filter((t) => !ahora.has(t.tag.id));
    previas.current = tags;
    if (!idas.length) return;
    setSaliendo((s) => [...s, ...idas]);
    const t = setTimeout(() => setSaliendo((s) => s.filter((x) => !idas.includes(x))), 320);
    return () => clearTimeout(t);
  }, [tags]);

  return (
    <>
      {tags.map((t) => (
        <span key={t.tag.id} className={alAbrir.has(t.tag.id) ? undefined : "anim-3-entra"}>
          <TagChip name={t.tag.name} color={t.tag.color} ai={t.source === "AI"} />
        </span>
      ))}
      {saliendo.filter((t) => !tags.some((x) => x.tag.id === t.tag.id)).map((t) => (
        <span key={`sale-${t.tag.id}`} className="anim-3-sale" aria-hidden>
          <TagChip name={t.tag.name} color={t.tag.color} ai={t.source === "AI"} />
        </span>
      ))}
    </>
  );
}
