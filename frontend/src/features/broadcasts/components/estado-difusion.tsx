import { cn } from "@/lib/utils";
import { etiquetaDeEstado, type BroadcastStatus } from "../types";

/** Colores con contraste AA sobre fondo claro y oscuro (los de `Badge` quedan por debajo en texto pequeño). */
const TONO: Record<BroadcastStatus, string> = {
  SCHEDULED: "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30",
  SENDING: "bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-500/30",
  FINISHED: "bg-green-100 text-green-900 border-green-300 dark:bg-green-500/15 dark:text-green-200 dark:border-green-500/30",
  CANCELED: "bg-surface-2 text-foreground border-border",
};

export function EstadoDifusion({ status }: { status: BroadcastStatus }) {
  return <span className={cn("inline-flex h-6 items-center rounded-full border px-2.5 text-[12px] font-semibold whitespace-nowrap", TONO[status] ?? TONO.CANCELED)}>{etiquetaDeEstado(status)}</span>;
}
