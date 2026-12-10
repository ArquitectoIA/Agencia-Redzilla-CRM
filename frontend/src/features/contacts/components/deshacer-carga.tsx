"use client";

import { useEffect, useState } from "react";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/primitives";
import { useDeshacerCarga, useUltimaCarga } from "../hooks/use-contacts";

/** Minutos que faltan para `fecha` (mínimo 1 mientras no haya vencido). */
function minutosHasta(venceEn: number, ahora: number): number {
  return Math.max(1, Math.ceil((venceEn - ahora) / 60_000));
}

/**
 * Aviso de la última carga manual: durante 10 minutos se puede deshacer. Borra solo a quienes esa carga creó y todavía no tienen
 * chats, notas, llamadas, oportunidades ni tareas. Pide confirmar porque no se puede volver atrás.
 */
export function DeshacerCarga({ activo }: { activo: boolean }) {
  const { data, dataUpdatedAt } = useUltimaCarga(activo);
  const deshacer = useDeshacerCarga();
  const [confirmando, setConfirmando] = useState(false);
  const [reloj, setAhora] = useState(() => Date.now());
  // El reloj avanza solo: los minutos que quedan y el momento en que el aviso desaparece.
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  // Cuándo vence, contado desde que llegó la respuesta con los segundos que el servidor dice que quedan.
  // El reloj nunca va por detrás de la respuesta: así, recién cargado, dice 10 y no 11.
  const ahora = Math.max(reloj, dataUpdatedAt);
  const venceEn = dataUpdatedAt + (data?.remainingSeconds ?? 0) * 1000;
  if (!activo || !data || venceEn <= ahora) return null;

  return (
    <Aviso
      tone="info"
      className="rounded-lg border border-border bg-surface px-4 py-2.5 text-[13px]"
      action={
        confirmando ? (
          <span className="flex items-center gap-2">
            <span className="text-[12.5px] font-medium">¿Eliminar {data.created === 1 ? "ese contacto" : `a esos ${data.created} contactos`}?</span>
            <Button size="sm" variant="primary" loading={deshacer.isPending} onClick={() => deshacer.mutate(data.id, { onSettled: () => setConfirmando(false) })}>
              Sí, deshacer
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirmando(false)} disabled={deshacer.isPending}>
              No
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setConfirmando(true)}>
            <Undo2 /> Deshacer carga
          </Button>
        )
      }
    >
      Se {data.created === 1 ? "cargó" : "cargaron"} <strong>{data.created}</strong> {data.created === 1 ? "contacto nuevo" : "contactos nuevos"}. Si fue un error, puedes deshacerlo durante {minutosHasta(venceEn, ahora)} min más.
    </Aviso>
  );
}
