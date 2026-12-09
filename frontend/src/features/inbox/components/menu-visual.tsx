"use client";

import { useRef } from "react";
import { Check, ImagePlus, Palette, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { Tip } from "@/components/ui/primitives";
import { DENSIDADES, FONDOS, useVista } from "@/features/shell/store/vista.store";
import { reducirImagen } from "@/lib/reducir-imagen";

/**
 * La configuración visual de la Bandeja en un solo botón: el fondo del chat (los de la plataforma o una imagen propia,
 * que se puede aclarar u oscurecer) y la densidad de la lista (compacta, normal o amplia). Se guarda en este navegador.
 */
export function MenuVisual() {
  const densidad = useVista((s) => s.densidad);
  const setDensidad = useVista((s) => s.setDensidad);
  const fondo = useVista((s) => s.fondo);
  const setFondo = useVista((s) => s.setFondo);
  const fondoPropio = useVista((s) => s.fondoPropio);
  const setFondoPropio = useVista((s) => s.setFondoPropio);
  const fondoBrillo = useVista((s) => s.fondoBrillo);
  const setFondoBrillo = useVista((s) => s.setFondoBrillo);
  const selectorDeFondo = useRef<HTMLInputElement>(null);
  const subirFondo = async (archivo?: File) => {
    if (!archivo) return;
    try {
      setFondoPropio(await reducirImagen(archivo));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo usar esa imagen");
    }
  };

  return (
    <>
      <DropdownMenu>
        <Tip content="Configuración visual">
          <DropdownTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Configuración visual">
              <Palette />
            </Button>
          </DropdownTrigger>
        </Tip>
        <DropdownContent align="end" className="max-h-[80vh] min-w-60 overflow-y-auto">
          <DropdownLabel>Fondo del chat</DropdownLabel>
          {FONDOS.map((f) => (
            <DropdownItem key={f.id} onSelect={() => setFondo(f.id)}>
              {f.nombre}
              {fondo === f.id ? <Check className="ml-auto !text-brand" /> : null}
            </DropdownItem>
          ))}
          <DropdownItem onSelect={() => (fondoPropio ? setFondo("propio") : selectorDeFondo.current?.click())}>
            Mi imagen
            {fondo === "propio" ? <Check className="ml-auto !text-brand" /> : null}
          </DropdownItem>
          <DropdownItem onSelect={() => selectorDeFondo.current?.click()}>
            <ImagePlus /> {fondoPropio ? "Cambiar mi imagen…" : "Subir mi imagen…"}
          </DropdownItem>
          {fondoPropio ? (
            // Control deslizante dentro del menú: se detienen los eventos para que no cierre ni mueva el foco del menú.
            <div className="px-3 py-2" onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Aclarar</span>
                <span>Oscurecer</span>
              </div>
              <input
                type="range"
                min={-70}
                max={70}
                step={5}
                value={fondoBrillo}
                onChange={(e) => setFondoBrillo(Number(e.target.value))}
                aria-label="Aclarar u oscurecer mi imagen"
                className="mt-1 w-44 accent-[var(--brand)]"
              />
            </div>
          ) : null}
          {fondoPropio ? (
            <DropdownItem onSelect={() => setFondoPropio(null)}>
              <Trash2 /> Quitar mi imagen
            </DropdownItem>
          ) : null}
          <DropdownSeparator />
          <DropdownLabel>Densidad de la lista</DropdownLabel>
          {DENSIDADES.map((d) => (
            <DropdownItem key={d.id} onSelect={() => setDensidad(d.id)}>
              <span className="flex flex-col">
                <span>{d.nombre}</span>
                <span className="text-xs text-muted">{d.detalle}</span>
              </span>
              {densidad === d.id ? <Check className="ml-auto !text-brand" /> : null}
            </DropdownItem>
          ))}
        </DropdownContent>
      </DropdownMenu>
      <input
        ref={selectorDeFondo}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Subir imagen de fondo"
        onChange={(e) => {
          void subirFondo(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
