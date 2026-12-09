"use client";

import { useState } from "react";
import { Palette } from "lucide-react";
import { Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export const COLORES = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#8b5cf6", "#ec4899"];

const HEX = /^#[0-9a-f]{6}$/i;
const aHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n) || 0)).toString(16).padStart(2, "0")).join("");
const aRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/**
 * Elegir el color de una etiqueta: la paleta de la plataforma o uno personalizado (paleta del navegador, código
 * hexadecimal #RRGGBB o rojo/verde/azul de 0 a 255). Lo usan «Nueva etiqueta» y «Administrar etiquetas».
 */
export function SelectorDeColor({ color, onChange }: { color: string; onChange: (hex: string) => void }) {
  const [personalizando, setPersonalizando] = useState(false);
  const [codigo, setCodigo] = useState(color);
  const elegir = (hex: string) => {
    onChange(hex.toLowerCase());
    setCodigo(hex.toLowerCase());
  };
  const escribirCodigo = (texto: string) => {
    setCodigo(texto);
    const con = texto.trim().startsWith("#") ? texto.trim() : "#" + texto.trim();
    if (HEX.test(con)) onChange(con.toLowerCase());
  };
  const esPersonalizado = !COLORES.includes(color);
  const [rojo, verde, azul] = aRgb(HEX.test(color) ? color : "#71717a");

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Color">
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
            <input type="color" aria-label="Paleta de colores" value={HEX.test(color) ? color : "#71717a"} onChange={(e) => elegir(e.target.value)} className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-border-input bg-surface p-1" />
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
  );
}
