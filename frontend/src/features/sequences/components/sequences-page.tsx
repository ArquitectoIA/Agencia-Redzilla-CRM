"use client";

import Link from "next/link";
import { ListOrdered, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Skeleton } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useSequenceMutations, useSequences } from "../hooks/use-sequences";

export function SequencesPage() {
  const { data, isPending } = useSequences();
  const { update } = useSequenceMutations();

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Secuencias"
        description="Una serie de mensajes con esperas por días. Se detiene sola si el contacto responde."
        actions={
          <Button variant="primary" size="lg" asChild>
            <Link href="/secuencias/nueva">
              <Plus /> Nueva secuencia
            </Link>
          </Button>
        }
      />

      {isPending ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : data?.length ? (
        <ul aria-label="Secuencias" className="grid gap-3">
          {data.map((s) => (
            <li key={s.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <ListOrdered className="size-5" />
                </span>
                <Link href={`/secuencias/${s.id}`} className="flex min-h-11 min-w-0 flex-1 basis-48 flex-col justify-center">
                  <p className="break-words font-semibold hover:text-brand">{s.name}</p>
                  <p className="text-[13px] text-muted">
                    {s.stepCount} {s.stepCount === 1 ? "paso" : "pasos"} · {s.activeCount} {s.activeCount === 1 ? "contacto en curso" : "contactos en curso"}
                  </p>
                </Link>
                <Badge tone={s.isActive ? "success" : "neutral"}>{s.isActive ? "Encendida" : "Apagada"}</Badge>
                <Button size="lg" variant="secondary" loading={update.isPending && update.variables?.id === s.id} onClick={() => update.mutate({ id: s.id, isActive: !s.isActive })}>
                  {s.isActive ? "Apagar" : "Encender"}
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <EmptyState title="Aún no hay secuencias" description="Crea una: queda apagada hasta que la revises y la enciendas." />
        </Card>
      )}
    </PageContainer>
  );
}
