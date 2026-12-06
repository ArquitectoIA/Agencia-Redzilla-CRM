"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { useBroadcastsAccess } from "../hooks/use-broadcasts";

/** Muestra la pantalla solo a quien puede usar difusiones; a los demás les explica qué hacer, sin pedirle nada al servidor. */
export function AccesoDifusiones({ children, sinPermiso }: { children: (permiso: true) => ReactNode; sinPermiso: ReactNode }) {
  const { canSend, isPending, error, reintentar } = useBroadcastsAccess();
  if (isPending) return <Skeleton className="h-40 rounded-2xl" />;
  // No se pudo preguntar: no se muestra nada de difusiones (falla cerrado), pero no se afirma que no haya permiso.
  if (error) {
    return (
      <>
        {sinPermiso}
        <Card className="space-y-3 p-6">
          <p className="font-semibold">No pudimos comprobar tu permiso</p>
          <p className="text-sm text-muted">Revisa tu conexión e inténtalo de nuevo.</p>
          <Button variant="secondary" size="sm" onClick={reintentar}>
            Reintentar
          </Button>
        </Card>
      </>
    );
  }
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
