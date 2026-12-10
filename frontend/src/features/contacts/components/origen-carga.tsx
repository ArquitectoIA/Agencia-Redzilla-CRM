"use client";

import { Field, Select } from "@/components/ui/primitives";
import { SOURCE_LABEL, type PersonSource } from "../types";

/** Orígenes que se pueden asignar a toda una carga. */
export const ORIGENES_CARGA: PersonSource[] = ["IMPORT", "META_AD", "WHATSAPP", "INSTAGRAM", "MESSENGER", "TELEGRAM", "TIKTOK", "WEBCHAT", "MANUAL"];

/** «¿De dónde vienen?»: el origen que reciben los contactos nuevos de la carga (y cuenta en las cifras, p. ej. Meta Ads). */
export function OrigenCarga({ value, onChange }: { value: PersonSource; onChange: (v: PersonSource) => void }) {
  return (
    <Field label="¿De dónde vienen estos contactos?" hint="Si son de campañas, elige Anuncio de Meta y cuentan en Meta Ads.">
      <Select value={value} onChange={(e) => onChange(e.target.value as PersonSource)}>
        {ORIGENES_CARGA.map((o) => (
          <option key={o} value={o}>
            {o === "IMPORT" ? "Importación (por defecto)" : SOURCE_LABEL[o]}
          </option>
        ))}
      </Select>
    </Field>
  );
}
