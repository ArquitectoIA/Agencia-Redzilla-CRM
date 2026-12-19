import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** En celular el botón chico amplía su zona de toque a 44 px sin cambiar su tamaño: una capa invisible centrada. */
const TOQUE_CELULAR =
  "max-md:[&:not(.absolute):not(.fixed):not(.sticky)]:relative max-md:after:absolute max-md:after:top-1/2 max-md:after:left-1/2 max-md:after:size-full max-md:after:min-h-11 max-md:after:min-w-11 max-md:after:-translate-x-1/2 max-md:after:-translate-y-1/2";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[background,color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-brand text-brand-foreground shadow-sm hover:brightness-110",
        secondary: "bg-surface text-foreground border border-border shadow-card hover:bg-surface-2",
        ghost: "text-foreground hover:bg-surface-2",
        subtle: "bg-surface-2 text-foreground hover:bg-border/60",
        danger: "bg-danger text-white hover:brightness-110",
        link: "text-brand underline-offset-4 hover:underline px-0",
      },
      size: {
        sm: `h-8 px-3 text-[13px] ${TOQUE_CELULAR}`,
        md: "h-10 px-4 max-md:h-11",
        lg: "h-11 px-5 text-[15px]",
        icon: `size-9 ${TOQUE_CELULAR}`,
        "icon-sm": `size-8 ${TOQUE_CELULAR}`,
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: ButtonProps) {
  if (asChild) {
    // Slot exige un único hijo: sin indicador de carga.
    return (
      <Slot.Root className={cn(buttonVariants({ variant, size }), className)} {...props}>
        {children}
      </Slot.Root>
    );
  }
  const Comp = "button";
  return (
    <Comp className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {loading ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Comp>
  );
}

export { buttonVariants };
