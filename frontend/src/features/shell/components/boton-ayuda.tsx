"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Verde de WhatsApp con letra oscura: resalta sobre las dos barras y pasa el contraste AA. */
export const VERDE_DE_AYUDA = "bg-[#25D366] text-[#052e16]";

export const IconoDeAyuda = ({ className }: { className?: string }) => <MessageCircle className={cn("size-4", className)} strokeWidth={2.5} aria-hidden />;

/**
 * Botón «Ayuda» de las barras (C6, módulo M13): acceso rápido a la sección «Ayuda» (C1). Vive en la barra de arriba
 * (computador y tableta) y en la de abajo (celular): quien lo pone decide cómo se ve con `className` y `children`.
 */
export function BotonAyuda({ className, children, "data-tour": zona }: { className?: string; children: ReactNode; "data-tour"?: string }) {
  const enAyuda = usePathname().startsWith("/ayuda");
  return (
    <Link href="/ayuda" aria-label="Ayuda" data-tour={zona} aria-current={enAyuda ? "page" : undefined} className={cn("cursor-pointer", className)}>
      {children}
    </Link>
  );
}
