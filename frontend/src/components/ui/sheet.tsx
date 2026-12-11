"use client";

import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Panel lateral: se desliza desde la derecha encima de la pantalla actual, para ver o editar algo sin salir de ella.
 * Se cierra con la «X», con Esc o tocando fuera. El título es solo para lectores de pantalla.
 */
export function Sheet({ open, onOpenChange, title, children, className }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; children: ReactNode; className?: string }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            "fixed inset-y-0 right-0 z-50 w-full max-w-[940px] overflow-y-auto [scrollbar-gutter:stable] border-l border-border bg-background shadow-pop outline-none sm:w-[92vw]",
            "data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in",
            className,
          )}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Close className="absolute top-4 right-4 z-10 rounded-full bg-surface p-2 text-muted shadow-card transition hover:bg-surface-2 hover:text-foreground" aria-label="Cerrar">
            <X className="size-4" />
          </DialogPrimitive.Close>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
