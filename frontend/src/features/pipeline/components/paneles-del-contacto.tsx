"use client";

import { useState } from "react";
import { ArrowLeft, X } from "lucide-react";
import { ContactProfilePage } from "@/features/contacts/components/contact-profile-page";
import { ChatPanel } from "@/features/inbox/components/chat-panel";
import { cn } from "@/lib/utils";

/**
 * Un panel que se desliza al aparecer y al irse: se queda montado mientras dura la animación de salida y guarda lo último
 * que mostraba para no vaciarse a mitad del movimiento.
 */
function usePresencia<T>(valor: T | null) {
  const [ultimo, setUltimo] = useState<T | null>(valor);
  const [montado, setMontado] = useState(valor !== null);
  if (valor !== null && valor !== ultimo) setUltimo(valor);
  if (valor !== null && !montado) setMontado(true);
  return {
    dato: valor ?? ultimo,
    abierto: valor !== null,
    montado: montado || valor !== null,
    terminar: () => {
      if (valor === null) setMontado(false);
    },
  };
}

const ANIMACION = "data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out";

/**
 * Lo que se abre a la derecha del embudo: la hoja de vida del contacto y, a su lado, el chat. Arriba hay una flecha hacia atrás
 * que oculta las dos cosas de una vez. Cada panel entra y sale deslizándose.
 */
export function PanelesDelContacto({
  fichaId,
  chat,
  canalId,
  hrefPaginaCompleta,
  hrefContacto,
  onAbrirChat,
  onCerrarFicha,
  onCerrarChat,
  onOcultarTodo,
}: {
  fichaId: string | null;
  chat: { id: string; personId: string } | null;
  /** Embudo de un número: el chat que se abre es el de ese número. */
  canalId?: string;
  hrefPaginaCompleta: (personId: string) => string;
  hrefContacto: (personId: string) => string;
  onAbrirChat: (conversationId: string, personId: string) => void;
  onCerrarFicha: () => void;
  onCerrarChat: () => void;
  onOcultarTodo: () => void;
}) {
  const ficha = usePresencia(fichaId);
  const conversacion = usePresencia(chat);
  if (!ficha.montado && !conversacion.montado) return null;
  const hoja = ficha.dato;
  const chatMostrado = conversacion.dato;

  return (
    <div data-dock className="fixed inset-y-0 right-0 z-30 flex w-full flex-col lg:w-max">
      {/* Flecha hacia atrás: oculta el chat y la hoja de vida a la vez. */}
      <div className="flex h-11 shrink-0 items-center justify-start border-b border-l border-border bg-surface px-3 animate-fade-in">
        <button
          type="button"
          onClick={onOcultarTodo}
          aria-label="Volver al embudo"
          title="Ocultar el chat y la hoja de vida"
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted transition hover:bg-foreground/[0.07] hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Volver al embudo
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        {ficha.montado && hoja ? (
          <aside
            aria-label="Hoja de vida del contacto"
            data-panel-ficha
            data-state={ficha.abierto ? "open" : "closed"}
            onAnimationEnd={(e) => e.target === e.currentTarget && ficha.terminar()}
            className={cn(
              "relative w-full shrink-0 overflow-y-auto border-l border-border bg-background shadow-pop [scrollbar-gutter:stable]",
              conversacion.abierto ? "lg:w-[min(480px,34vw)]" : "lg:w-[min(600px,42vw)]",
              ANIMACION,
            )}
          >
            <button
              type="button"
              onClick={onCerrarFicha}
              aria-label="Cerrar la hoja de vida"
              title="Cerrar la hoja de vida"
              className="absolute top-4 right-4 z-10 grid size-9 cursor-pointer place-items-center rounded-full bg-surface text-muted shadow-card transition hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-4" />
            </button>
            <ContactProfilePage key={hoja} personId={hoja} variant="panel" canalId={canalId} hrefPaginaCompleta={hrefPaginaCompleta(hoja)} onChat={(id) => onAbrirChat(id, hoja)} />
          </aside>
        ) : null}
        {conversacion.montado && chatMostrado ? (
          <aside
            aria-label="Chat del contacto"
            data-panel-chat
            data-state={conversacion.abierto ? "open" : "closed"}
            onAnimationEnd={(e) => e.target === e.currentTarget && conversacion.terminar()}
            className={cn("absolute inset-0 z-10 shrink-0 lg:relative lg:inset-auto", ficha.abierto ? "lg:w-[min(700px,50vw)]" : "lg:w-[min(760px,56vw)]", ANIMACION)}
          >
            <div className="flex h-full min-h-0 flex-col overflow-hidden border-l border-border bg-surface shadow-pop [&>*]:h-full [&>*]:min-h-0">
              <ChatPanel key={chatMostrado.id} conversationId={chatMostrado.id} enPanel onCerrar={onCerrarChat} hrefContacto={hrefContacto(chatMostrado.personId)} />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
