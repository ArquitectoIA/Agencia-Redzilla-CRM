"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Workflow, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Skeleton, Switch } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { timeAgo } from "@/lib/format";
import { useAutomationMutations, useAutomations } from "../hooks/use-automations";
import { AUTOMATION_TEMPLATES } from "../templates";
import { NombrePlantillaHoja } from "./nombre-plantilla-hoja";
import { TRIGGER_LABEL } from "../types";

export function AutomationsPage() {
  const router = useRouter();
  const { data, isPending } = useAutomations();
  const { create, update } = useAutomationMutations();
  const [plantilla, setPlantilla] = useState<(typeof AUTOMATION_TEMPLATES)[number] | null>(null);

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Automatizaciones"
        description="Reglas «cuando pase esto, haz esto»: palabras clave, condiciones, esperas, acciones y webhooks."
        actions={
          <Button variant="primary" className="max-md:h-11" asChild>
            <Link href="/automatizaciones/nueva">
              <Plus /> Nueva automatización
            </Link>
          </Button>
        }
      />

      {isPending ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : data?.length ? (
        <div className="grid gap-3">
          {data.map((a) => (
            <Card key={a.id} className="flex items-center gap-4 p-4">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
                <Workflow className="size-5" />
              </span>
              <Link href={`/automatizaciones/${a.id}`} className="min-w-0 flex-1">
                <p className="truncate font-semibold hover:text-brand">{a.name}</p>
                <p className="text-[13px] text-muted">
                  <Zap className="inline size-3.5" /> {TRIGGER_LABEL[a.trigger.type]}
                  {a.trigger.keywords?.length ? ` · «${a.trigger.keywords.join("», «")}»` : ""} · {a.graph.nodes.length - 1} pasos · {a.runCount} ejecuciones
                  {a.lastRunAt ? ` · última ${timeAgo(a.lastRunAt)}` : ""}
                </p>
              </Link>
              <Badge tone={a.isActive ? "success" : "neutral"}>{a.isActive ? "Activa" : "Apagada"}</Badge>
              <Switch checked={a.isActive} onCheckedChange={(v) => update.mutate({ id: a.id, isActive: v })} label="Activar" />
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState title="Aún no hay automatizaciones" description="Empieza con una plantilla: queda apagada hasta que la revises y la actives." />
        </Card>
      )}

      <div>
        <h2 className="mb-3 font-display text-lg font-bold">Empieza con una plantilla</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {AUTOMATION_TEMPLATES.map((t) => (
            <Card key={t.name} className="flex flex-col p-4">
              <p className="font-semibold">{t.name}</p>
              <p className="mt-1 flex-1 text-[13px] text-muted">{t.description}</p>
              <Button
                size="sm"
                className="mt-3 self-start max-md:h-11"
                onClick={() => setPlantilla(t)}
              >
                Usar plantilla
              </Button>
            </Card>
          ))}
        </div>
      </div>
      <NombrePlantillaHoja
        plantilla={plantilla?.name ?? null}
        usados={data?.map((a) => a.name) ?? []}
        creando={create.isPending}
        onCerrar={() => setPlantilla(null)}
        onCrear={(name) => {
          if (!plantilla) return;
          create.mutate(
            { name, trigger: plantilla.trigger, graph: plantilla.graph, isActive: false },
            { onSuccess: (a) => router.push(`/automatizaciones/${a.id}`) },
          );
        }}
      />
    </PageContainer>
  );
}
