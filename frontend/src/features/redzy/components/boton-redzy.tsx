"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";
import { useRedzy } from "../store/redzy.store";

/** Botón de Redzy en la barra de arriba (computador y tableta): su carita y su nombre, siempre en el mismo lugar. */
export function BotonRedzy({ className }: { className?: string }) {
  const abrir = useRedzy((s) => s.abrir);
  return (
    <button type="button" onClick={abrir} aria-label="Redzy, tu asistente" data-tour="redzy" className={cn("inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-brand pr-3.5 pl-1.5 font-bold text-white transition hover:brightness-110 lg:h-9", className)}>
      <Image src="/redzy/saluda.webp" alt="" width={32} height={32} className="size-8 object-contain" />
      Redzy
    </button>
  );
}

/** Botón redondo pequeño para la cabecera de un chat en celular (ahí no hay barra de abajo). Mide 44 px para el dedo. */
export function BotonRedzyChat() {
  const abrir = useRedzy((s) => s.abrir);
  return (
    <button type="button" onClick={abrir} aria-label="Redzy, tu asistente" data-testid="redzy-en-chat" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand/15 ring-1 ring-brand/40 ring-inset">
      <Image src="/redzy/saluda.webp" alt="" width={36} height={36} className="size-9 object-contain" />
    </button>
  );
}
