"use client";

import type { ReactNode } from "react";
import { Card, Skeleton } from "@/components/ui/primitives";
import { useBroadcastsAccess } from "../hooks/use-broadcasts";

/** Muestra la pantalla solo a quien puede usar difusiones; a los demás les explica qué hacer, sin pedirle nada al servidor. */
export function AccesoDifusiones({ children, sinPermiso }: { children: (permiso: true) => ReactNode; sinPermiso: ReactNode }) {
  const { canSend, isPending } = useBroadcastsAccess();
  if (isPending) return <Skeleton className="h-40 rounded-2xl" />;
  if (!canSend) {
    return (
      <>
        {sinPermiso}
        <Card className="p-6">
          <p className="font-semibold">No tienes permiso para usar difusiones</p>
          <p className="mt-1 text-sm text-muted">Un propietario o administrador te lo puede dar en Ajustes, en la pestaña Equipo.</p>
        </Card>
      </>
    );
  }
  return <>{children(true)}</>;
}
