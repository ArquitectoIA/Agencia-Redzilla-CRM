"use client";

import { Avatar as AvatarPrimitive, Switch as SwitchPrimitive, Tooltip as TooltipPrimitive } from "radix-ui";
import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { cn, initials } from "@/lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg border border-border-input bg-surface px-3 max-md:h-11 text-sm text-foreground shadow-card outline-none transition placeholder:text-muted focus:border-brand/50 focus:ring-4 focus:ring-ring/30 disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-20 w-full rounded-lg border border-border-input bg-surface px-3 py-2 text-sm text-foreground shadow-card outline-none transition placeholder:text-muted focus:border-brand/50 focus:ring-4 focus:ring-ring/30",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-10 w-full appearance-none max-md:h-11 rounded-lg border border-border-input bg-surface bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2371717a%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[position:right_10px_center] bg-no-repeat pr-8 pl-3 text-sm shadow-card outline-none focus:ring-4 focus:ring-ring/30",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("mb-1.5 block text-[13px] font-medium text-foreground", className)} {...props} />;
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      {children}
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-2xl border border-border bg-surface shadow-card", className)} {...props} />;
}

export function CardHeader({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-4", className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

const badgeTones = {
  neutral: "bg-surface-2 text-foreground/80 border-border",
  brand: "bg-brand-soft text-brand border-brand/20",
  success: "bg-success/10 text-success border-success/20",
  warning: "bg-warning/10 text-warning border-warning/25",
  danger: "bg-danger/10 text-danger border-danger/20",
  info: "bg-info/10 text-info border-info/20",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: keyof typeof badgeTones }) {
  return (
    <span
      className={cn("inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[11px] font-medium whitespace-nowrap [&_svg]:size-3", badgeTones[tone], className)}
      {...props}
    />
  );
}

/** Chip de etiqueta: todas iguales, sin borde, con fondo claro y texto más oscuro del mismo color; las automáticas llevan además «IA». */
export function TagChip({ name, color, ai, onRemove, removeOnHover }: { name: string; color?: string; ai?: boolean; onRemove?: () => void; /** La «×» aparece al pasar el cursor o al enfocar con teclado (en pantallas táctiles se ve siempre). */ removeOnHover?: boolean }) {
  const c = color ?? "#71717a";
  return (
    <span
      className="group/chip inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium"
      style={{ background: `${c}1a`, color: `color-mix(in oklab, ${c} 72%, black)` }}
    >
      {ai ? <span className="text-[10px] font-bold opacity-80">Redzy</span> : null}
      {name}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          className={removeOnHover ? "ml-0.5 opacity-60 hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:-mr-1 [@media(hover:hover)]:w-0 [@media(hover:hover)]:overflow-hidden [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/chip:mr-0 [@media(hover:hover)]:group-hover/chip:w-3 [@media(hover:hover)]:group-hover/chip:opacity-100 [@media(hover:hover)]:focus-visible:mr-0 [@media(hover:hover)]:focus-visible:w-3 [@media(hover:hover)]:focus-visible:opacity-100" : "ml-0.5 opacity-60 hover:opacity-100"}
          aria-label={`Quitar ${name}`}
        >
          ×
        </button>
      ) : null}
    </span>
  );
}

export function Avatar({ name, src, size = 36, className, ring }: { name?: string | null; src?: string | null; size?: number; className?: string; ring?: string }) {
  const hue = [...(name ?? "?")].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  return (
    <AvatarPrimitive.Root
      className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold select-none", className)}
      style={{ width: size, height: size, fontSize: Math.max(size * 0.38, 9), background: `hsl(${hue} 55% 92%)`, color: `hsl(${hue} 45% 32%)`, boxShadow: ring ? `0 0 0 2px var(--surface), 0 0 0 4px ${ring}` : undefined }}
    >
      {src ? <AvatarPrimitive.Image src={src} alt={name ?? ""} className="size-full object-cover" /> : null}
      <AvatarPrimitive.Fallback>{initials(name)}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

export function Switch({ checked, onCheckedChange, disabled, label }: { checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className="relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full bg-border transition data-[state=checked]:bg-brand disabled:opacity-50"
    >
      <SwitchPrimitive.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  );
}

export function Tip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6} className="z-50 max-w-64 animate-fade-in rounded-md bg-foreground px-2.5 py-1.5 text-xs text-background shadow-pop">
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-surface-2", className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">{children}</kbd>;
}

export function Segmented<T extends string>({ value, onChange, options, className, label, disabled, deslizante }: { disabled?: boolean; value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; /** Nombre del grupo para quien usa lector de pantalla. */ label?: string; /** La selección es una franja de color de marca que se desliza de una opción a otra (como la del menú lateral). */ deslizante?: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const franja = useRef<HTMLSpanElement>(null);
  const yaMedido = useRef(false);
  useLayoutEffect(() => {
    if (!deslizante) return;
    const medir = () => {
      const activo = caja.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
      const f = franja.current;
      if (!activo || !f) return;
      // La primera vez se coloca sin deslizar.
      if (!yaMedido.current) f.style.transition = "none";
      f.style.width = `${activo.offsetWidth}px`;
      f.style.transform = `translateX(${activo.offsetLeft}px)`;
      f.style.opacity = "1";
      if (!yaMedido.current) {
        void f.offsetWidth;
        f.style.transition = "";
        yaMedido.current = true;
      }
    };
    medir();
    const observador = new ResizeObserver(medir);
    if (caja.current) observador.observe(caja.current);
    return () => observador.disconnect();
  }, [deslizante, value]);
  return (
    <div ref={caja} role={label ? "group" : undefined} aria-label={label} className={cn("relative inline-flex rounded-lg border border-border-input bg-surface-2 p-0.5", className)}>
      {deslizante ? <span ref={franja} aria-hidden className="pointer-events-none absolute top-0.5 left-0 h-7 max-md:h-11 rounded-md bg-brand opacity-0 transition-[transform,width,opacity] duration-300 ease-out" /> : null}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative h-7 rounded-md px-3 text-[13px] font-medium max-md:h-11 text-muted transition disabled:opacity-60",
            value === o.value && (deslizante ? "text-white" : "bg-surface text-foreground shadow-card"),
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const avisoTones = {
  danger: "bg-danger/10 text-danger",
  warning: "bg-warning/10 text-warning",
  info: "bg-surface-2 text-foreground/80",
};

/** Mensaje dentro de la pantalla, junto a lo que explica. `action`: qué puede hacer la persona (por ejemplo, reintentar). */
export function Aviso({ tone = "danger", action, className, children }: { tone?: keyof typeof avisoTones; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] break-words", avisoTones[tone], className)}>
      <span className="min-w-0">{children}</span>
      {action}
    </div>
  );
}
