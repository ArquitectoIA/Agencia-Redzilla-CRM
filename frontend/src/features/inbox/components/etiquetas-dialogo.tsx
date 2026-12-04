"use client";

import { useState } from "react";
import { Check, Palette, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useContactMutations, useTags } from "@/features/contacts/hooks/use-contacts";
import { useSettingsMutations } from "@/features/settings/hooks/use-settings";
import { cn } from "@/lib/utils";

/** Lo mínimo que se necesita de la persona: su id y las etiquetas que ya tiene. */
export interface PersonaEtiquetable {
  id: string;
  name: string | null;
  tags: { tag: { id: string } }[];
}

const COLORES = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#8b5cf6", "#ec4899"];

const HEX = /^#[0-9a-f]{6}$/i;
const aHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n) || 0)).toString(16).padStart(2, "0")).join("");
const aRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/**
 * Pone o quita etiquetas (las «listas» de la Bandeja) a una conversación, con casillas, como en WhatsApp. Marcar una la
 * pone al instante; desmarcarla la quita (con «Deshacer»). Quien puede administrar el catálogo (dueño, administrador y
 * gerente) puede crear una etiqueta nueva aquí mismo: el catálogo es cerrado y lo usa también el agente de IA.
 */
export function EtiquetasDialogo({ persona, open, onOpenChange }: { persona: PersonaEtiquetable; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: catalogo } = useTags();
  const contacto = useContactMutations(persona.id);
  const { createTag } = useSettingsMutations();
  const rol = useActiveAccount()?.role;
  const puedeCrear = !!rol && ["OWNER", "ADMIN", "MANAGER"].includes(rol);
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState(COLORES[5]!);
  // Color personalizado: paleta de la plataforma, código hexadecimal (#RRGGBB) o rojo/verde/azul (0 a 255).
  const [personalizando, setPersonalizando] = useState(false);
  const [codigo, setCodigo] = useState(COLORES[5]!);
  const elegir = (hex: string) => {
    setColor(hex.toLowerCase());
    setCodigo(hex.toLowerCase());
  };
  const escribirCodigo = (texto: string) => {
    setCodigo(texto);
    const con = texto.trim().startsWith("#") ? texto.trim() : "#" + texto.trim();
    if (HEX.test(con)) setColor(con.toLowerCase());
  };
  const esPersonalizado = !COLORES.includes(color);
  const [rojo, verde, azul] = aRgb(color);
  const puestas = new Set(persona.tags.map((t) => t.tag.id));

  function alternar(id: string) {
    if (puestas.has(id)) contacto.untag.mutate(id);
    else contacto.tag.mutate(id);
  }
  function crear() {
    const limpio = nombre.trim();
    if (!limpio) return;
    createTag.mutate(
      { name: limpio, color },
      {
        onSuccess: (nueva) => {
          setNombre("");
          // La etiqueta recién creada queda puesta en este chat.
          contacto.tag.mutate(nueva.id);
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Etiquetas" description={persona.name ? `Para ${persona.name}` : undefined} className="max-w-sm">
      {catalogo?.length ? (
        <ul className="-mx-2 max-h-72 space-y-0.5 overflow-y-auto">
          {catalogo.map((t) => {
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
                  <span className="size-3 shrink-0 rounded-full" style={{ background: t.color }} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition", puesta ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2 hover:border-foreground/80")}>{puesta ? <Check className="size-4" strokeWidth={3} /> : null}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">Todavía no hay etiquetas{puedeCrear ? ". Crea la primera aquí abajo." : ". Pídele a un administrador que cree algunas."}</p>
      )}
      {puedeCrear ? (
        <div className="mt-4 space-y-2 border-t border-border pt-4">
          <p className="text-xs font-medium text-muted">Nueva etiqueta</p>
          <div className="flex gap-2">
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && crear()} placeholder="Ej.: 💰 Por pagar" maxLength={40} />
            <Button variant="primary" onClick={crear} disabled={!nombre.trim() || createTag.isPending} aria-label="Crear etiqueta">
              <Plus />
            </Button>
          </div>
          <div className="flex gap-1.5" role="radiogroup" aria-label="Color">
            {COLORES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={`Color ${c}`}
                onClick={() => elegir(c)}
                className={cn("size-6 rounded-full ring-offset-2 ring-offset-surface", color === c && "ring-2 ring-foreground/60")}
                style={{ background: c }}
              />
            ))}
            <button
              type="button"
              aria-label="Color personalizado"
              aria-expanded={personalizando}
              title="Elegir un color personalizado"
              onClick={() => setPersonalizando((v) => !v)}
              className={cn(
                "ml-1 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border-2 border-foreground/40 bg-surface px-2.5 text-xs font-semibold shadow-card transition hover:border-brand hover:bg-brand-soft",
                (esPersonalizado || personalizando) && "border-brand bg-brand-soft",
              )}
            >
              <span aria-hidden className="grid size-4 place-items-center rounded-full text-white" style={{ background: esPersonalizado ? color : "conic-gradient(#ef4444, #eab308, #22c55e, #3b82f6, #8b5cf6, #ef4444)" }}>
                <Palette className="size-3 drop-shadow" />
              </span>
              Personalizado
            </button>
          </div>
          {personalizando ? (
            <div className="space-y-2 rounded-xl border border-border bg-surface-2/60 p-3">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Paleta de colores"
                  value={color}
                  onChange={(e) => elegir(e.target.value)}
                  className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-1"
                />
                <label className="flex-1 text-xs font-medium text-muted">
                  Código
                  <Input aria-label="Código del color" value={codigo} onChange={(e) => escribirCodigo(e.target.value)} placeholder="#3b82f6" maxLength={7} spellCheck={false} className="mt-1 font-mono" />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["Rojo", rojo, (n: number) => aHex(n, verde, azul)],
                    ["Verde", verde, (n: number) => aHex(rojo, n, azul)],
                    ["Azul", azul, (n: number) => aHex(rojo, verde, n)],
                  ] as const
                ).map(([nombreCanal, valor, hacer]) => (
                  <label key={nombreCanal} className="text-xs font-medium text-muted">
                    {nombreCanal}
                    <Input aria-label={nombreCanal} type="number" min={0} max={255} inputMode="numeric" value={valor} onChange={(e) => elegir(hacer(Number(e.target.value)))} className="mt-1" />
                  </label>
                ))}
              </div>
              <p className="flex items-center gap-2 text-xs text-muted">
                <span aria-hidden className="size-4 rounded-full" style={{ background: color }} /> Así se verá la etiqueta: <span className="font-mono">{color}</span>
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
