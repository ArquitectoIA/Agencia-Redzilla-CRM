"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { Badge, Tip } from "@/components/ui/primitives";

type Ventana = { applies: boolean; expiresAt: string | null; isOpen: boolean };

/**
 * La persona aún no ha escrito en este chat (aunque lo haya hecho a otro número): la ventana aplica, no está abierta y no
 * tiene cierre. No es lo mismo que una ventana que se abrió y ya cerró.
 */
export const aunNoTeEscribio = (w: Ventana) => w.applies && !w.isOpen && !w.expiresAt;

/**
 * Si la ventana de 24 h está cerrada ahora mismo. El servidor lo dice al cargar el chat; si el plazo se cumple
 * con el chat abierto, aquí se nota al momento, sin recargar.
 */
export function useVentanaCerrada(w: Ventana) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!w.applies || !w.isOpen || !w.expiresAt) return;
    const falta = new Date(w.expiresAt).getTime() - Date.now();
    // setTimeout no admite esperas de más de unos 24 días; la ventana nunca dura tanto.
    const espera = setTimeout(() => setAhora(Date.now()), Math.max(0, Math.min(falta, 2_000_000_000)) + 250);
    return () => clearTimeout(espera);
  }, [w.applies, w.isOpen, w.expiresAt]);
  if (!w.applies) return false;
  return !w.isOpen || (w.expiresAt != null && new Date(w.expiresAt).getTime() <= ahora);
}

/** Cuenta regresiva de la ventana de 24 h de WhatsApp (visibilidad del estado del sistema). */
export function WindowCountdown({ window: w }: { window: Ventana }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!w.applies) return null;
  if (aunNoTeEscribio(w)) {
    return (
      <Tip content="Aún no hay mensajes suyos en este chat: solo se le puede escribir con una plantilla aprobada">
        <Badge tone="neutral">
          <Timer /> Aún no te ha escrito
        </Badge>
      </Tip>
    );
  }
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
    <Tip content="Ventana de 24 h de WhatsApp: tiempo que queda para responder con texto libre">
      <Badge tone={h < 2 ? "warning" : "neutral"}>
        <Timer /> Ventana · {h} h {m} min
      </Badge>
    </Tip>
  );
}
