"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useSyncTemplates, useTemplates } from "@/features/inbox/hooks/use-inbox";
import { CATEGORY_LABEL } from "@/features/inbox/lib/plantillas";
import type { MessageTemplate, TemplateSyncResult } from "@/features/inbox/types";

const STATUS: Record<MessageTemplate["status"], { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  APPROVED: { label: "Aprobada", tone: "success" },
  PENDING: { label: "En revisión", tone: "warning" },
  REJECTED: { label: "Rechazada", tone: "danger" },
  PAUSED: { label: "Pausada", tone: "warning" },
  DISABLED: { label: "Desactivada", tone: "danger" },
  OTHER: { label: "No disponible", tone: "neutral" },
};

function ResultadoActualizacion({ result }: { result: TemplateSyncResult }) {
  if (!result.accounts.length) return <p role="status" className="px-5 pt-3 text-[13px] text-muted">No hay números de WhatsApp reales conectados: no hay nada que traer de Meta.</p>;
  return (
    <ul role="status" className="space-y-1 px-5 pt-3 text-[13px]">
      {result.accounts.map((a, i) => (
        <li key={i} className={a.ok ? "text-success" : "text-danger"}>
          <span className="font-medium">{a.channels.join(", ")}:</span> {a.ok ? `${a.count} ${a.count === 1 ? "plantilla" : "plantillas"} al día.` : a.error}
        </li>
      ))}
    </ul>
  );
}

/** Plantillas de WhatsApp de la empresa. Solo propietario y administrador pueden traerlas de Meta. */
export function PlantillasCard() {
  const role = useActiveAccount()?.role;
  const { data: templates, isPending, error } = useTemplates();
  const sync = useSyncTemplates();
  const canSync = role === "OWNER" || role === "ADMIN";
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        className="flex-wrap"
        title="Plantillas de WhatsApp"
        description="Los mensajes aprobados por Meta para escribir cuando pasaron más de 24 horas"
        action={
          canSync ? (
            <Button variant="secondary" size="sm" loading={sync.isPending} onClick={() => sync.mutate()}>
              {!sync.isPending ? <RefreshCw /> : null} Actualizar plantillas
            </Button>
          ) : null
        }
      />
      {sync.data ? <ResultadoActualizacion result={sync.data} /> : null}
      {isPending ? (
        <div className="p-5">
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error ? (
        <p role="alert" className="p-5 text-sm text-danger">{error.message}</p>
      ) : !templates.length ? (
        <p className="p-5 text-sm text-muted">Todavía no hay plantillas. {canSync ? "Pulsa «Actualizar plantillas» para traerlas de Meta." : "Un propietario o administrador puede traerlas de Meta."}</p>
      ) : (
        <ul className="divide-y divide-border px-5 py-2">
          {templates.map((t) => (
            <li key={t.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium break-all">{t.name}</p>
                <span className="text-[12px] text-muted">{t.language}</span>
                <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                <Badge tone={t.category === "MARKETING" ? "warning" : "neutral"}>{CATEGORY_LABEL[t.category]}</Badge>
                {t.structure.unsupported ? <Badge tone="info">Aún no disponible</Badge> : null}
              </div>
              <p className="mt-1 text-[13px] break-words whitespace-pre-wrap text-muted">{t.structure.body || "(sin texto)"}</p>
              {t.structure.unsupported ? <p className="mt-1 text-[12px] text-info">{t.structure.unsupported}</p> : null}
              <p className="mt-1 text-[12px] text-muted">{t.wabaId ? (t.channels?.length ? t.channels.join(", ") : "Sin número conectado") : "De ejemplo (números simulados)"}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
