"use client";

import { useState } from "react";
import Link from "next/link";
import { Megaphone, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Card, Skeleton } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useBroadcasts, useCancelBroadcast } from "../hooks/use-broadcasts";
import type { Broadcast } from "../types";
import { AccesoDifusiones } from "./acceso-difusiones";
import { FilaDifusion } from "./fila-difusion";

const NUEVA = "/difusiones/nueva";

export function BroadcastsPage() {
  return (
    <PageContainer className="space-y-6">
      <AccesoDifusiones sinPermiso={<PageHeader title="Difusiones" description="Mensajes de plantilla a muchas personas a la vez." />}>{() => <Contenido />}</AccesoDifusiones>
    </PageContainer>
  );
}

function Contenido() {
  const { data, isPending, error, refetch, isRefetching } = useBroadcasts(true);
  const cancel = useCancelBroadcast();
  // Solo se guarda cuál: el texto del diálogo se lee de la fila viva, que puede cambiar de estado mientras está abierto.
  const [aCancelarId, setACancelarId] = useState<string | null>(null);
  const viva = data?.find((b) => b.id === aCancelarId);
  const aCancelar = viva && (viva.status === "SCHEDULED" || viva.status === "SENDING") ? viva : null;

  return (
    <>
      <PageHeader
        title="Difusiones"
        description="Mensajes de plantilla a muchas personas a la vez. Aquí ves cómo va cada una."
        actions={
          <Button variant="primary" asChild>
            <Link href={NUEVA}>
              <Plus /> Nueva difusión
            </Link>
          </Button>
        }
      />

      {isPending && !error ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : error ? (
        <Aviso
          action={
            <Button size="sm" variant="secondary" loading={isRefetching} onClick={() => refetch()}>
              Intentar de nuevo
            </Button>
          }
        >
          No pudimos cargar las difusiones. {error.message}
        </Aviso>
      ) : data?.length ? (
        <ul aria-label="Difusiones" className="grid gap-3">
          {data.map((b) => (
            <FilaDifusion key={b.id} difusion={b} onCancel={(b: Broadcast) => setACancelarId(b.id)} />
          ))}
        </ul>
      ) : (
        <Card>
          <EmptyState
            title="Aún no hay difusiones"
            description="Cuando crees una, aquí verás cuántos mensajes salieron, llegaron, se vieron y recibieron respuesta."
            action={
              <Button variant="primary" asChild>
                <Link href={NUEVA}>
                  <Megaphone /> Nueva difusión
                </Link>
              </Button>
            }
          />
        </Card>
      )}

      <Dialog
        open={!!aCancelar}
        onOpenChange={(abierto) => !abierto && setACancelarId(null)}
        title="¿Cancelar esta difusión?"
        description={
          aCancelar
            ? aCancelar.status === "SENDING"
              ? `«${aCancelar.name}» dejará de enviarse. Los mensajes que ya salieron no se pueden recoger; solo se detiene lo que falta.`
              : `«${aCancelar.name}» no saldrá. No se envía ningún mensaje.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setACancelarId(null)}>
              No, dejarla
            </Button>
            <Button
              variant="danger"
              loading={cancel.isPending}
              onClick={() => aCancelar && cancel.mutate(aCancelar.id, { onSettled: () => setACancelarId(null) })}
            >
              Sí, cancelar
            </Button>
          </>
        }
      />
    </>
  );
}
