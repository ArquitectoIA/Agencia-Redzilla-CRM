"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { Badge, Tip } from "@/components/ui/primitives";

/** Cuenta regresiva de la ventana de 24 h de WhatsApp (visibilidad del estado del sistema). */
export function WindowCountdown({ window: w }: { window: { applies: boolean; expiresAt: string | null; isOpen: boolean } }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!w.applies) return null;
  if (!w.isOpen || !w.expiresAt) {
    return (
      <Tip content="Fuera de la ventana solo se pueden enviar plantillas aprobadas">
        <Badge tone="neutral">
          <Timer /> Ventana cerrada
        </Badge>
      </Tip>
    );
  }
  const ms = new Date(w.expiresAt).getTime() - now;
  const h = Math.max(0, Math.floor(ms / 3_600_000));
  const m = Math.max(0, Math.floor((ms % 3_600_000) / 60_000));
  return (
    <Tip content="Tiempo que queda para responder con texto libre">
      <Badge tone={h < 2 ? "warning" : "neutral"}>
        <Timer /> {h} h {m} min
      </Badge>
    </Tip>
  );
}
