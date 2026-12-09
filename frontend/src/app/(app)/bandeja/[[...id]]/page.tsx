"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { Inbox } from "lucide-react";
import { ChatPanel } from "@/features/inbox/components/chat-panel";
import { useFiltrosBandeja } from "@/features/inbox/hooks/use-filtros-bandeja";
import { Mascot } from "@/components/brand/brand";
import { Kbd } from "@/components/ui/primitives";

/** Bandeja: el chat al centro y los detalles a la derecha. La lista está en el diseño de la ruta (layout.tsx). */
export default function InboxPage() {
  const params = useParams<{ id?: string[] }>();
  const activeId = params.id?.[0];
  return activeId ? (
    <Suspense fallback={<div className="chat-pattern flex-1" />}>
      <ChatConLista conversationId={activeId} />
    </Suspense>
  ) : (
    <div className="hidden flex-1 flex-col items-center bg-surface-2/40 justify-center gap-4 text-center md:flex">
      <Mascot pose="trabajando" size={150} className="shadow-pop" />
      <div>
        <h2 className="font-display text-lg font-bold">Elige una conversación</h2>
        <p className="mt-1 max-w-xs text-sm text-muted">El resumen y las etiquetas de la IA te dicen qué necesita cada cliente antes de leer todo el chat.</p>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Inbox className="size-3.5" /> Busca con <Kbd>Ctrl K</Kbd>
      </p>
    </div>
  );
}

/** El botón «Volver» (en móvil) regresa a la lista con la misma vista y los mismos filtros. */
function ChatConLista({ conversationId }: { conversationId: string }) {
  const { consulta, filtros } = useFiltrosBandeja();
  return <ChatPanel key={conversationId} conversationId={conversationId} volverHref={consulta ? `/bandeja?${consulta}` : "/bandeja"} archivada={!!filtros.archived} />;
}
