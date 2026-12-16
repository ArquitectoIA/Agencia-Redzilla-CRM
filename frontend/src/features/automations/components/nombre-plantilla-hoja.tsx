"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Field, Input } from "@/components/ui/primitives";
import { NOMBRE_MAXIMO, NOMBRE_MINIMO, nombreLibre } from "../lib/nombres";

/**
 * Pide el nombre de la automatización que nace de una plantilla (U12). Sube desde abajo (hoja de U4) en celular y en
 * computador. Ya viene con un nombre que no se repite; si la persona lo cambia por uno usado, el servidor le agrega el número.
 */
export function NombrePlantillaHoja({
  plantilla,
  usados,
  creando,
  onCrear,
  onCerrar,
}: {
  plantilla: string | null;
  usados: string[];
  creando: boolean;
  onCrear: (nombre: string) => void;
  onCerrar: () => void;
}) {
  return (
    <HojaInferior open={plantilla !== null} onOpenChange={(v) => !v && onCerrar()} title="Nombre de la automatización" description="Puedes cambiarlo después.">
      {plantilla !== null ? <Formulario key={plantilla} plantilla={plantilla} usados={usados} creando={creando} onCrear={onCrear} /> : null}
    </HojaInferior>
  );
}

function Formulario({ plantilla, usados, creando, onCrear }: { plantilla: string; usados: string[]; creando: boolean; onCrear: (nombre: string) => void }) {
  const [nombre, setNombre] = useState(() => nombreLibre(plantilla, usados));
  const valido = nombre.trim().length >= NOMBRE_MINIMO;
  return (
    <form
      id="form-nombre-plantilla"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valido && !creando) onCrear(nombre.trim());
      }}
    >
      <Field label="Nombre" hint={`De ${NOMBRE_MINIMO} a ${NOMBRE_MAXIMO} caracteres`}>
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={NOMBRE_MAXIMO} inputMode="text" autoComplete="off" autoFocus className="max-md:h-11 max-md:text-base" />
      </Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!valido} loading={creando}>
        Crear automatización
      </Button>
    </form>
  );
}
