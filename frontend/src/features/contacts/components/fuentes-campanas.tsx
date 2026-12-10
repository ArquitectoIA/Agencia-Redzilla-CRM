"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Megaphone } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/primitives";
import { fullDate } from "@/lib/format";
import type { ConversationListItem } from "@/features/inbox/types";
import { SOURCE_LABEL, type PersonSource } from "../types";
import { OrigenIcono } from "./origen-icono";

/** Solo enlaces web normales: lo que llega de un anuncio no se abre si no es http(s). */
const enlaceSeguro = (url?: string) => {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
};

function Copiable({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(valor);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 1500);
      }}
      title={`Copiar ${etiqueta}`}
      className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[11.5px] text-muted transition hover:text-foreground"
    >
      <span className="font-sans font-medium">{etiqueta}</span> {valor}
      {copiado ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
    </button>
  );
}

/**
 * «Fuentes y campañas»: de qué anuncio (o por dónde) llegó el cliente, con el identificador de la publicación (Post ID) y el
 * enlace a la campaña. Sale de cada conversación que empezó desde un anuncio; si no hubo ninguno, se dice por dónde llegó.
 */
export function FuentesCampanas({ conversations, source }: { conversations: ConversationListItem[]; source: PersonSource | null }) {
  const campanas = conversations.filter((c) => c.referral);

  return (
    <Card>
      <CardHeader title="Fuentes y campañas" description="De dónde llegó este cliente" />
      <div className="space-y-2 p-3">
        {campanas.length === 0 ? (
          <div className="flex items-center gap-2 px-2 py-2 text-[13px] text-muted">
            {source ? <OrigenIcono source={source} size={20} /> : <Megaphone className="size-4" />}
            {source ? `Llegó por ${SOURCE_LABEL[source]}. No viene de un anuncio.` : "No sabemos de dónde llegó."}
          </div>
        ) : (
          campanas.map((c) => {
            const r = c.referral!;
            const link = enlaceSeguro(r.source_url);
            const tipo = r.source_type === "post" ? "Publicación" : "Anuncio";
            return (
              <div key={c.id} className="flex gap-3 rounded-xl border border-border px-3 py-2.5">
                <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2">
                  {enlaceSeguro(r.thumbnail_url) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={enlaceSeguro(r.thumbnail_url)!} alt="" className="size-full object-cover" />
                  ) : (
                    <Megaphone className="size-5 text-muted" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[13.5px] font-semibold">{r.headline ?? `${tipo} de Meta`}</p>
                  {r.body ? <p className="line-clamp-2 text-[12.5px] text-muted">{r.body}</p> : null}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-[11.5px] font-medium text-brand">{tipo} · Click-to-WhatsApp</span>
                    {r.source_id ? <Copiable etiqueta="Post ID" valor={r.source_id} /> : null}
                  </div>
                  <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted">
                    <span>
                      {c.channel.name} · {fullDate(c.createdAt)}
                    </span>
                    {link ? (
                      <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                        Ver campaña <ExternalLink className="size-3" />
                      </a>
                    ) : null}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}
