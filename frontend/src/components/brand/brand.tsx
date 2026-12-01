import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Isotipo y logotipo de Redzilla. En marca blanca se reemplazan por el logo de la cuenta. */
export function Logo({ variant = "red", className, logoUrl }: { variant?: "red" | "white" | "black"; className?: string; logoUrl?: string }) {
  if (logoUrl) return <img src={logoUrl} alt="Logo" className={cn("h-8 w-auto object-contain", className)} />;
  return (
    <Image
      src={`/brand/logo-horizontal-${variant}.png`}
      alt="Redzilla"
      width={1257}
      height={339}
      priority
      className={cn("h-8 object-contain object-left", className)}
      style={{ width: "auto" }}
    />
  );
}

export function Isotype({ variant = "red", className, size = 32 }: { variant?: "red" | "white" | "black"; className?: string; size?: number }) {
  return <Image src={`/brand/isotipo-${variant}.png`} alt="Redzy" width={size} height={Math.round(size * 0.84)} className={cn("h-auto", className)} style={{ width: size }} />;
}

export type MascotPose = "trabajando" | "orden" | "renovacion";

export function Mascot({ pose = "orden", className, size = 160 }: { pose?: MascotPose; className?: string; size?: number }) {
  return (
    <Image
      src={`/brand/mascota-${pose}.jpg`}
      alt="Redzy, la mascota de Redzilla"
      width={size}
      height={size}
      className={cn("rounded-2xl object-cover", className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Estado vacío que enseña (paradoja del usuario activo): mascota, qué pasa y qué hacer. */
export function EmptyState({ title, description, action, pose = "orden", compact }: { title: string; description?: ReactNode; action?: ReactNode; pose?: MascotPose; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compact ? "gap-2 py-8" : "gap-3 py-14")}>
      <Mascot pose={pose} size={compact ? 88 : 132} className="shadow-card" />
      <div className="max-w-sm">
        <h3 className="font-display text-base font-bold">{title}</h3>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
