"use client";

import { Dialog as DialogPrimitive, DropdownMenu as Menu, Popover as PopoverPrimitive } from "radix-ui";
import { ChevronRight, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  centered = false,
  brand = false,
  icon,
  headerExtra,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** El título (y la descripción) van centrados respecto a la ventana. */
  centered?: boolean;
  /** Encabezado de impacto: banda con el color de la marca, título en blanco y, si se da, un icono y un espacio extra (por ejemplo los pasos). */
  brand?: boolean;
  icon?: ReactNode;
  headerExtra?: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100%-32px)] max-w-lg -translate-x-1/2 -translate-y-1/2 animate-dialog-in rounded-2xl bg-surface shadow-pop",
            brand ? "flex flex-col overflow-hidden" : "overflow-y-auto border border-border",
            className,
          )}
        >
          {brand ? (
            <div className="relative shrink-0 bg-brand px-6 pt-5 pb-5 text-white">
              <div className="relative flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  {icon ? <span className="grid size-10 shrink-0 place-items-center">{icon}</span> : null}
                  <div>
                    <DialogPrimitive.Title className="font-display text-xl font-bold">{title}</DialogPrimitive.Title>
                    {description ? <DialogPrimitive.Description className="mt-0.5 text-sm text-white/80">{description}</DialogPrimitive.Description> : null}
                  </div>
                </div>
                <DialogPrimitive.Close className="grid size-7 place-items-center rounded-full bg-white text-brand shadow-sm transition hover:bg-white/90" aria-label="Cerrar">
                  <X className="size-4" strokeWidth={2.75} />
                </DialogPrimitive.Close>
              </div>
              {headerExtra ? <div className="relative mt-4">{headerExtra}</div> : null}
            </div>
          ) : (
            <div className={cn("flex items-start justify-between gap-4 px-6 pt-5", centered && "relative justify-center")}>
              <div className={cn(centered && "px-8 text-center")}>
                <DialogPrimitive.Title className="font-display text-lg font-bold">{title}</DialogPrimitive.Title>
                {description ? <DialogPrimitive.Description className="mt-1 text-sm text-muted">{description}</DialogPrimitive.Description> : null}
              </div>
              <DialogPrimitive.Close className={cn("rounded-md p-1 text-muted hover:bg-surface-2 hover:text-foreground", centered && "absolute top-5 right-5")} aria-label="Cerrar">
                <X className="size-4" />
              </DialogPrimitive.Close>
            </div>
          )}
          {children ? <div className={cn("px-6 py-4", brand && "scroll-brand min-h-0 flex-1 overflow-y-auto")}>{children}</div> : null}
          {footer ? <div className={cn("flex justify-end gap-2 border-t border-border px-6 py-3", brand && "shrink-0")}>{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const DropdownMenu = Menu.Root;
export const DropdownTrigger = Menu.Trigger;

export function DropdownContent({ className, children, ...props }: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content
        sideOffset={6}
        className={cn("z-50 min-w-48 animate-fade-in rounded-xl border border-border bg-surface p-1 shadow-pop", className)}
        {...props}
      >
        {children}
      </Menu.Content>
    </Menu.Portal>
  );
}

export function DropdownItem({ className, ...props }: ComponentProps<typeof Menu.Item>) {
  return (
    <Menu.Item
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-[highlighted]:bg-surface-2 data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownLabel({ children }: { children: ReactNode }) {
  return <Menu.Label className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{children}</Menu.Label>;
}

export function DropdownSeparator() {
  return <Menu.Separator className="my-1 h-px bg-border" />;
}

export function Popover({
  trigger,
  children,
  align = "start",
  className,
  open,
  onOpenChange,
  side,
  label,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
  /** Opcionales: para abrirlo o cerrarlo desde fuera (por ejemplo, al elegir algo). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  side?: "top" | "bottom" | "left" | "right";
  /** Nombre del panel para quien usa lector de pantalla. */
  label?: string;
}) {
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content align={align} side={side} sideOffset={6} aria-label={label} className={cn("z-50 w-72 animate-fade-in rounded-xl border border-border bg-surface p-3 shadow-pop", className)}>
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** Submenú dentro de un menú (p. ej. «Silenciar notificaciones» → 8 horas, 1 semana…). */
export const DropdownSub = Menu.Sub;

export function DropdownSubTrigger({ className, children, ...props }: ComponentProps<typeof Menu.SubTrigger>) {
  return (
    <Menu.SubTrigger
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-[highlighted]:bg-surface-2 data-[state=open]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-muted",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRight className="ml-auto" />
    </Menu.SubTrigger>
  );
}

export function DropdownSubContent({ className, children, ...props }: ComponentProps<typeof Menu.SubContent>) {
  return (
    <Menu.Portal>
      <Menu.SubContent sideOffset={6} collisionPadding={8} className={cn("z-50 min-w-44 animate-fade-in rounded-xl border border-border bg-surface p-1 shadow-pop", className)} {...props}>
        {children}
      </Menu.SubContent>
    </Menu.Portal>
  );
}
