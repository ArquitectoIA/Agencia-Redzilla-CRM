"use client";

import { useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, Bell, BellOff, Check, ChevronDown, Eraser, MailCheck, MailOpen, MoreHorizontal, Pin, PinOff, ShieldBan, ShieldCheck, Star, Tag, Trash2, UserCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { cn } from "@/lib/utils";
import type { AccionDeLote } from "../hooks/use-inbox";

/**
 * Arriba de la lista, mientras se eligen chats: un botón grande para elegir todos los que están cargados (o quitar la
 * elección), cuántos hay elegidos y la X para salir.
 */
export function BarraSuperiorDeLote({ elegidos, visibles, onTodos, onNinguno, onCancelar }: { elegidos: number; visibles: number; onTodos: () => void; onNinguno: () => void; onCancelar: () => void }) {
  const todos = visibles > 0 && elegidos >= visibles;
  return (
    <div role="toolbar" aria-label="Elegir chats" className="flex shrink-0 items-center gap-2 border-y-2 border-brand/40 bg-brand-soft px-3 py-2">
      <button
        type="button"
        onClick={todos ? onNinguno : onTodos}
        disabled={visibles === 0}
        className={cn(
          "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border-2 px-3 text-[13.5px] font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50",
          todos ? "border-brand bg-brand text-brand-foreground hover:brightness-110" : "border-brand bg-surface text-brand hover:bg-brand hover:text-brand-foreground",
        )}
      >
        <span aria-hidden className={cn("grid size-5 place-items-center rounded-md border-2", todos ? "border-white bg-white text-brand" : "border-current")}>
          {todos ? <Check className="size-3.5" strokeWidth={4} /> : null}
        </span>
        {todos ? "Quitar selección" : `Elegir todos (${visibles})`}
      </button>
      <span aria-live="polite" className="min-w-0 flex-1 truncate text-[13px] font-semibold">
        {elegidos === 0 ? "Elige chats" : elegidos === 1 ? "1 elegido" : `${elegidos} elegidos`}
      </span>
      <Button variant="ghost" size="icon-sm" onClick={onCancelar} aria-label="Cancelar selección">
        <X />
      </Button>
    </div>
  );
}

type Confirmar = "bloquear" | "vaciar" | "eliminar";

const TEXTO_DE_CONFIRMAR: Record<Confirmar, { titulo: (n: string) => string; detalle: string; boton: string }> = {
  bloquear: {
    titulo: (n) => `¿Bloquear a los contactos de ${n}?`,
    detalle: "Dejarán de verse en la bandeja normal (los encuentras en «Bloqueados»), no se les podrá escribir ni responderá el bot. Además se intentará bloquearlos en el canal por donde escribieron.",
    boton: "Bloquear",
  },
  vaciar: {
    titulo: (n) => `¿Vaciar ${n}?`,
    detalle: "Se borran las conversaciones, las notas y las etiquetas de la ficha para todo el equipo, y no se puede deshacer. Los chats siguen en la bandeja, vacíos. Los contactos NO se eliminan.",
    boton: "Vaciar",
  },
  eliminar: {
    titulo: (n) => `¿Eliminar ${n} de la bandeja?`,
    detalle: "Se vacían igual y además salen de la bandeja; solo vuelven al buscarlos o si el cliente escribe de nuevo. No se puede deshacer. Los contactos NO se eliminan.",
    boton: "Eliminar",
  },
};

/** Botón de la barra de acciones: ícono y texto, del mismo tamaño para que se lean como una sola botonera. */
function Boton({ children, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button size="sm" variant="secondary" {...props}>
      {children}
    </Button>
  );
}

/** Un botón que abre sus opciones (fijar o quitar de fijadas, silenciar por cuánto tiempo, etc.). */
function ConOpciones({ icono, texto, deshabilitado, children }: { icono: ReactNode; texto: string; deshabilitado: boolean; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <Boton disabled={deshabilitado}>
          {icono} {texto} <ChevronDown className="-mr-1 !size-3.5 opacity-60" />
        </Boton>
      </DropdownTrigger>
      <DropdownContent align="start" side="top" className="min-w-52">
        {children}
      </DropdownContent>
    </DropdownMenu>
  );
}

/**
 * Abajo de la lista, mientras se eligen chats: todo lo que el menú ⋯ de una fila permite, aplicado a todos los elegidos
 * a la vez. Lo que borra o bloquea pide confirmar diciendo a cuántos chats afecta.
 */
export function BarraDeLote({
  elegidos,
  archivadas,
  ocupada,
  puedeAsignarse,
  onAccion,
}: {
  elegidos: number;
  archivadas: boolean;
  ocupada: boolean;
  puedeAsignarse: boolean;
  onAccion: (accion: AccionDeLote) => void;
}) {
  const sinElegir = elegidos === 0 || ocupada;
  const rol = useActiveAccount()?.role;
  const puedeVaciar = !!rol && ["OWNER", "ADMIN", "MANAGER"].includes(rol);
  const { data: catalogo } = useTags();
  const [confirmando, setConfirmando] = useState<Confirmar | null>(null);
  const [etiquetando, setEtiquetando] = useState(false);
  const [horasAbierto, setHorasAbierto] = useState(false);
  const [horasTexto, setHorasTexto] = useState("");
  const horas = Number(horasTexto);
  const horasValidas = Number.isInteger(horas) && horas >= 1 && horas <= 24 * 365;
  const cuantos = `${elegidos} ${elegidos === 1 ? "chat" : "chats"}`;

  return (
    <div role="toolbar" aria-label="Acciones sobre los chats elegidos" data-tapa-ayuda className="max-h-[38vh] shrink-0 space-y-2 overflow-y-auto border-t border-border bg-surface px-3 py-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{elegidos === 0 ? "Acciones (elige chats primero)" : `Acciones para ${cuantos}`}</p>
      {/* En el celular las acciones van en una sola fila que se desliza: así la lista de chats no queda aplastada. */}
      <div className="flex flex-wrap gap-1.5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-1 max-sm:[scrollbar-width:none] max-sm:[&>*]:shrink-0">
        <Boton disabled={sinElegir} onClick={() => onAccion({ tipo: "leer" })}>
          <MailOpen /> Marcar leídos
        </Boton>
        <Boton disabled={sinElegir} onClick={() => onAccion({ tipo: "noleer" })}>
          <MailCheck /> Marcar no leídos
        </Boton>
        <Boton disabled={sinElegir} onClick={() => onAccion({ tipo: archivadas ? "desarchivar" : "archivar" })}>
          {archivadas ? <ArchiveRestore /> : <Archive />} {archivadas ? "Desarchivar" : "Archivar"}
        </Boton>
        {puedeAsignarse && !archivadas ? (
          <Boton disabled={sinElegir} onClick={() => onAccion({ tipo: "asignarme" })}>
            <UserCheck /> Asignarme
          </Boton>
        ) : null}
        {archivadas ? null : (
          <ConOpciones icono={<Pin />} texto="Fijar" deshabilitado={sinElegir}>
            <DropdownItem onSelect={() => onAccion({ tipo: "fijar" })}>
              <Pin /> Fijar chats
            </DropdownItem>
            <DropdownItem onSelect={() => onAccion({ tipo: "desfijar" })}>
              <PinOff /> Quitar de fijadas
            </DropdownItem>
          </ConOpciones>
        )}
        <ConOpciones icono={<Star />} texto="Favoritos" deshabilitado={sinElegir}>
          <DropdownItem onSelect={() => onAccion({ tipo: "favorito" })}>
            <Star /> Agregar a favoritos
          </DropdownItem>
          <DropdownItem onSelect={() => onAccion({ tipo: "quitarFavorito" })}>
            <Star /> Quitar de favoritos
          </DropdownItem>
        </ConOpciones>
        <ConOpciones icono={<BellOff />} texto="Silenciar" deshabilitado={sinElegir}>
          <DropdownLabel>Silenciar notificaciones</DropdownLabel>
          <DropdownItem onSelect={() => onAccion({ tipo: "silenciar", duracion: "8h" })}>8 horas</DropdownItem>
          <DropdownItem onSelect={() => onAccion({ tipo: "silenciar", duracion: "1w" })}>1 semana</DropdownItem>
          <DropdownItem onSelect={() => onAccion({ tipo: "silenciar", duracion: "always" })}>Siempre</DropdownItem>
          <DropdownItem onSelect={() => setHorasAbierto(true)}>Personalizado…</DropdownItem>
          <DropdownSeparator />
          <DropdownItem onSelect={() => onAccion({ tipo: "activarSonido" })}>
            <Bell /> Activar sonido
          </DropdownItem>
        </ConOpciones>
        <Boton disabled={sinElegir} onClick={() => setEtiquetando(true)}>
          <Tag /> Etiquetas…
        </Boton>
        <ConOpciones icono={<MoreHorizontal />} texto="Más" deshabilitado={sinElegir}>
          <DropdownItem onSelect={() => setConfirmando("bloquear")} className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger">
            <ShieldBan /> Bloquear contactos
          </DropdownItem>
          <DropdownItem onSelect={() => onAccion({ tipo: "desbloquear" })}>
            <ShieldCheck /> Desbloquear contactos
          </DropdownItem>
          {puedeVaciar ? (
            <>
              <DropdownSeparator />
              <DropdownItem onSelect={() => setConfirmando("vaciar")} className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger">
                <Eraser /> Vaciar chats
              </DropdownItem>
              <DropdownItem onSelect={() => setConfirmando("eliminar")} className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger">
                <Trash2 /> Eliminar chats
              </DropdownItem>
            </>
          ) : null}
        </ConOpciones>
      </div>

      {confirmando ? (
        <Dialog
          open
          onOpenChange={(v) => !v && setConfirmando(null)}
          title={TEXTO_DE_CONFIRMAR[confirmando].titulo(cuantos)}
          description={TEXTO_DE_CONFIRMAR[confirmando].detalle}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmando(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const tipo = confirmando;
                  setConfirmando(null);
                  onAccion({ tipo });
                }}
              >
                {TEXTO_DE_CONFIRMAR[confirmando].boton} {cuantos}
              </Button>
            </>
          }
        />
      ) : null}

      <Dialog
        open={horasAbierto}
        onOpenChange={setHorasAbierto}
        title={`Silenciar ${cuantos}`}
        description="¿Por cuántas horas quieres silenciarlos?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setHorasAbierto(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!horasValidas}
              onClick={() => {
                setHorasAbierto(false);
                onAccion({ tipo: "silenciar", duracion: { hours: horas } });
              }}
            >
              Silenciar
            </Button>
          </>
        }
      >
        <label className="block text-xs font-medium text-muted">
          Cantidad de horas
          <Input aria-label="Cantidad de horas" type="number" min={1} max={24 * 365} inputMode="numeric" value={horasTexto} onChange={(e) => setHorasTexto(e.target.value)} className="mt-1" />
        </label>
      </Dialog>

      <Dialog open={etiquetando} onOpenChange={setEtiquetando} title={`Etiquetas para ${cuantos}`} description="Agrega o quita una etiqueta a todos los elegidos." className="max-w-sm">
        {catalogo?.length ? (
          <ul className="-mx-1 max-h-72 space-y-1 overflow-y-auto px-1">
            {catalogo.map((t) => (
              <li key={t.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5">
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: t.color }} />
                <span className="min-w-0 flex-1 truncate text-sm">{t.name}</span>
                <Button size="sm" variant="secondary" disabled={ocupada} onClick={() => onAccion({ tipo: "etiquetar", tagId: t.id })} aria-label={`Agregar ${t.name}`}>
                  Agregar
                </Button>
                <Button size="sm" variant="ghost" disabled={ocupada} onClick={() => onAccion({ tipo: "quitarEtiqueta", tagId: t.id })} aria-label={`Quitar ${t.name}`}>
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Todavía no hay etiquetas.</p>
        )}
      </Dialog>
    </div>
  );
}
