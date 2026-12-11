"use client";

import { useSyncExternalStore } from "react";
import { IconoWhatsApp } from "./canal-icons";

/** Reloj que avisa cada minuto: sirve para que el fondo y las fechas se actualicen solos. */
function suscribirMinuto(cb: () => void) {
  const t = setInterval(cb, 60_000);
  return () => clearInterval(t);
}

/* ───────── [E-10] Fondo que cambia de tono entre día, tarde y noche según la hora ───────── */
type Tono = "dia" | "tarde" | "noche";
const TONOS: Record<Tono, { base: string; a: string; b: string; c: string }> = {
  // día: más claro y cálido
  dia: { base: "#3d0b0e", a: "radial-gradient(circle at 35% 35%, #ff5d4d 0%, #c2262a 50%, transparent 72%)", b: "radial-gradient(circle at 40% 30%, #f0403c 0%, #7d1218 55%, transparent 72%)", c: "radial-gradient(circle, #ff7a3d 0%, transparent 70%)" },
  // tarde: los colores originales
  tarde: { base: "#2a0508", a: "radial-gradient(circle at 35% 35%, #ff2d34 0%, #9c0f17 50%, transparent 72%)", b: "radial-gradient(circle at 40% 30%, #e52228 0%, #5c070d 55%, transparent 72%)", c: "radial-gradient(circle, #c4121a 0%, transparent 70%)" },
  // noche: más profundo, con un toque vino
  noche: { base: "#14040a", a: "radial-gradient(circle at 35% 35%, #a3182f 0%, #4a0a1c 50%, transparent 72%)", b: "radial-gradient(circle at 40% 30%, #7a1226 0%, #2a0610 55%, transparent 72%)", c: "radial-gradient(circle, #5b1030 0%, transparent 70%)" },
};
function tonoActual(): Tono {
  const h = new Date().getHours();
  return h >= 6 && h < 16 ? "dia" : h >= 16 && h < 19 ? "tarde" : "noche";
}

export function FondoDiaNoche() {
  const tono = useSyncExternalStore(suscribirMinuto, tonoActual, () => "tarde" as Tono);
  const t = TONOS[tono];
  return (
    <div aria-hidden className="login-fondo pointer-events-none absolute inset-0 overflow-hidden transition-colors duration-1000" style={{ backgroundColor: t.base }}>
      {/* [G-3] Óvalos inclinados en lugar de círculos */}
      <div className="absolute -top-[25%] -left-[20%] h-[70vmin] w-[150vmin] -rotate-[22deg]">
        <div className="login-deriva-a size-full rounded-[50%] opacity-80 blur-[60px]" style={{ backgroundImage: t.a }} />
      </div>
      <div className="absolute -right-[30%] -bottom-[30%] h-[75vmin] w-[165vmin] -rotate-[18deg]">
        <div className="login-deriva-b size-full rounded-[50%] opacity-80 blur-[60px]" style={{ backgroundImage: t.b }} />
      </div>
      <div className="absolute top-[28%] left-[25%] h-[34vmin] w-[90vmin] rotate-[14deg]">
        <div className="login-deriva-c size-full rounded-[50%] opacity-35 blur-[45px]" style={{ backgroundImage: t.c }} />
      </div>
    </div>
  );
}

/* ───────── [E-18] Botón flotante de ayuda que abre WhatsApp de soporte ───────── */
export function AyudaFlotante() {
  const numero = (process.env.NEXT_PUBLIC_SOPORTE_WHATSAPP ?? "").replace(/\D/g, "");
  const texto = encodeURIComponent("Hola, necesito ayuda para ingresar a Redzilla CRM.");
  const href = numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
  return (
    <a
      href={href}
      target="_blank" aria-label="¿Necesitas ayuda? Escríbenos por WhatsApp"
      rel="noopener noreferrer"
      className="login-pop login-pie fixed right-4 bottom-4 z-40 inline-flex items-center gap-2 rounded-full bg-white py-2 pr-2 pl-2 text-sm 2xl:pr-4 font-semibold text-zinc-800 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.5)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-8px_rgba(0,0,0,0.55)]"
      style={{ animationDelay: "1800ms" }}
    >
      <span className="grid size-8 place-items-center rounded-full bg-[#25d366]/15">
        <IconoWhatsApp className="size-5" />
      </span>
      <span className="hidden 2xl:inline">¿Necesitas ayuda?</span>
    </a>
  );
}
