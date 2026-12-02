"use client";

import { Suspense, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { ConversationList } from "@/features/inbox/components/conversation-list";
import { Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/**
 * La lista vive en el diseño de la ruta y no en la página: al abrir un chat solo cambia el panel de la derecha.
 * La lista no se vuelve a montar, así conserva su desplazamiento, su búsqueda y lo ya cargado (antes se perdían los
 * filtros al abrir un chat). En móvil la lista se oculta mientras hay un chat abierto.
 */
export default function BandejaLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ id?: string[] }>();
  const activeId = params.id?.[0];
  return (
    <div className="flex h-full min-h-0 flex-1">
      <div className={cn("h-full", activeId ? "hidden md:flex" : "flex w-full md:w-auto")}>
        <Suspense fallback={<ListaCargando />}>
          <ConversationList activeId={activeId} />
        </Suspense>
      </div>
      {children}
    </div>
  );
}

function ListaCargando() {
  return (
    <section className="flex h-full w-full flex-col border-r border-border bg-surface md:w-[360px] md:shrink-0 lg:w-[380px]">
      <div className="space-y-3 px-4 pt-4 pb-3">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-9 w-full" />
      </div>
    </section>
  );
}
