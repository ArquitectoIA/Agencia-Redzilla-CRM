"use client";

import { useState } from "react";
import { Check, Plus, Settings2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useContactMutations, useTags } from "@/features/contacts/hooks/use-contacts";
import { cn } from "@/lib/utils";
import { AdministrarEtiquetas } from "./administrar-etiquetas";
import { NuevaEtiqueta } from "./nueva-etiqueta";

/** Lo mínimo que se necesita de la persona: su id y las etiquetas que ya tiene. */
export interface PersonaEtiquetable {
  id: string;
  name: string | null;
  tags: { tag: { id: string } }[];
}

/**
 * Pone o quita etiquetas (las «listas» de la Bandeja) a una conversación, con casillas, como en WhatsApp. Marcar una la
 * pone al instante; desmarcarla la quita (con «Deshacer»). Crear etiquetas nuevas («Nueva etiqueta») y administrarlas se abre desde
 * aquí o desde el filtro de etiquetas de la lista (solo dueño, administrador y gerente): el catálogo es cerrado y lo usa
 * también el agente de IA.
 */
export function EtiquetasDialogo({ persona, open, onOpenChange }: { persona: PersonaEtiquetable; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: catalogo } = useTags();
  const contacto = useContactMutations(persona.id);
  const rol = useActiveAccount()?.role;
  const puedeCrear = !!rol && ["OWNER", "ADMIN", "MANAGER"].includes(rol);
  const [administrando, setAdministrando] = useState(false);
  const [creando, setCreando] = useState(false);
  const puestas = new Set(persona.tags.map((t) => t.tag.id));

  function alternar(id: string) {
    if (puestas.has(id)) contacto.untag.mutate(id);
    else contacto.tag.mutate(id);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Etiquetas" description={persona.name ? `Para ${persona.name}` : undefined} className="max-w-sm">
      {catalogo?.length ? (
        <div className="-mx-2 max-h-72 overflow-y-auto">
          {[
            { clave: "normales", titulo: null, lista: catalogo.filter((t) => !t.systemKey) },
            { clave: "sistema", titulo: "Del sistema", lista: catalogo.filter((t) => !!t.systemKey) },
          ]
            .filter((g) => g.lista.length)
            .map((g) => (
              <div key={g.clave} role="group" aria-label={g.titulo ?? "Etiquetas"}>
                {g.titulo ? <p className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">{g.titulo} · las pone la IA</p> : null}
                <ul className="space-y-0.5">
          {g.lista.map((t) => {
            const puesta = puestas.has(t.id);
            return (
              <li key={t.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={puesta}
                  onClick={() => alternar(t.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-2"
                >
                  {t.systemKey ? <Sparkles aria-hidden className="size-4 shrink-0" style={{ color: t.color }} /> : <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: t.color }} />}
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition", puesta ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2 hover:border-foreground/80")}>{puesta ? <Check className="size-4" strokeWidth={3} /> : null}</span>
                </button>
              </li>
            );
          })}
                </ul>
              </div>
            ))}
        </div>
      ) : (
        <p className="text-sm text-muted">Todavía no hay etiquetas{puedeCrear ? ". Crea la primera en «Administrar etiquetas»." : ". Pídele a un administrador que cree algunas."}</p>
      )}
      {puedeCrear ? (
        <div className="mt-4 grid gap-2 border-t border-border pt-4">
          <Button variant="ghost" size="sm" className="w-full border border-border-input" onClick={() => setCreando(true)}>
            <Plus /> Nueva etiqueta
          </Button>
          <Button variant="ghost" size="sm" className="w-full border border-border-input" onClick={() => setAdministrando(true)}>
            <Settings2 /> Administrar etiquetas
          </Button>
        </div>
      ) : null}
      <AdministrarEtiquetas open={administrando} onOpenChange={setAdministrando} />
      <NuevaEtiqueta open={creando} onOpenChange={setCreando} />
    </Dialog>
  );
}
