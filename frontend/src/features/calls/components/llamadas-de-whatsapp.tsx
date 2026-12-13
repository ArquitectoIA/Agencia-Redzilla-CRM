"use client";

import { useQuery } from "@tanstack/react-query";
import { PhoneIncoming, PhoneMissed, PhoneOff } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { callsService } from "../api/calls.service";
import { reloj } from "../lib/llamadas-activas";
import type { EstadoDeLlamada } from "../types";

const RESULTADO: Record<EstadoDeLlamada, { texto: string; tono: string; icono: typeof PhoneIncoming }> = {
  RINGING: { texto: "Sonando", tono: "bg-amber-500/15 text-amber-700", icono: PhoneIncoming },
  ANSWERING: { texto: "En curso", tono: "bg-emerald-500/12 text-emerald-700", icono: PhoneIncoming },
  ACCEPTED: { texto: "En curso", tono: "bg-emerald-500/12 text-emerald-700", icono: PhoneIncoming },
  ENDED: { texto: "Contestada", tono: "bg-emerald-500/12 text-emerald-700", icono: PhoneIncoming },
  REJECTED: { texto: "Rechazada", tono: "bg-red-500/12 text-red-700", icono: PhoneOff },
  MISSED: { texto: "No atendida", tono: "bg-amber-500/15 text-amber-700", icono: PhoneMissed },
};

/** «Llamadas de WhatsApp» en la ficha: las que entraron por el número, de la más nueva a la más vieja. */
export function LlamadasDeWhatsapp({ personId }: { personId: string }) {
  const acc = useSession((s) => s.activeAccountId);
  const { data } = useQuery({ queryKey: ["calls", acc, "persona", personId], queryFn: () => callsService.dePersona(personId), enabled: !!acc, staleTime: 15_000 });
  if (!data || data.length === 0) return null;
  return (
    <Card>
      <CardHeader title="Llamadas de WhatsApp" description="Las que este cliente hizo al número de la empresa" />
      <div className="space-y-2 p-3" data-testid="llamadas-de-whatsapp">
        {data.map((c) => {
          const r = RESULTADO[c.status];
          const Icono = r.icono;
          return (
            <div key={c.id} className="flex gap-3 rounded-xl border border-border px-3 py-2.5">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", r.tono)}>
                <Icono className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">
                  Recibida · {r.texto}
                  {c.durationSec ? <span className="ml-2 text-[12px] font-normal text-muted">{reloj(c.durationSec)}</span> : null}
                </p>
                <p className="text-[12px] text-muted">{fullDate(c.startedAt)}</p>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
