"use client";

import { useParams } from "next/navigation";
import { Inbox } from "lucide-react";
import { ConversationList } from "@/features/inbox/components/conversation-list";
import { ChatPanel } from "@/features/inbox/components/chat-panel";
import { Mascot } from "@/components/brand/brand";
import { Kbd } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/** Bandeja: lista a la izquierda, chat al centro y detalles a la derecha (como WhatsApp y Gmail). */
export default function InboxPage() {
  const params = useParams<{ id?: string[] }>();
  const activeId = params.id?.[0];
  return (
    <div className="flex h-full min-h-0 flex-1">
      <div className={cn("h-full", activeId ? "hidden md:flex" : "flex w-full md:w-auto")}>
        <ConversationList activeId={activeId} />
      </div>
      {activeId ? (
        <ChatPanel key={activeId} conversationId={activeId} />
      ) : (
        <div className="chat-pattern hidden flex-1 flex-col items-center justify-center gap-4 text-center md:flex">
          <Mascot pose="trabajando" size={150} className="shadow-pop" />
          <div>
            <h2 className="font-display text-lg font-bold">Elige una conversación</h2>
            <p className="mt-1 max-w-xs text-sm text-muted">
              El resumen y las etiquetas de la IA te dicen qué necesita cada cliente antes de leer todo el chat.
            </p>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Inbox className="size-3.5" /> Busca con <Kbd>Ctrl K</Kbd>
          </p>
        </div>
      )}
    </div>
  );
}
