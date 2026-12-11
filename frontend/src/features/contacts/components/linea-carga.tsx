"use client";

import { Field, Select } from "@/components/ui/primitives";
import { useContactStats } from "../hooks/use-contacts";

/** «Canal a Vincular»: los contactos quedan en la pestaña de ese número o cuenta aunque aún no hayan chateado. */
export function LineaCarga({ value, onChange, obligatorio = false }: { value: string; onChange: (v: string) => void; obligatorio?: boolean }) {
  const { data } = useContactStats("");
  const lineas = data?.channels ?? [];
  if (lineas.length === 0) return null;
  return (
    <Field label={obligatorio ? "Canal a Vincular *" : "Canal a Vincular"} hint={obligatorio ? "Aparecerán en la pestaña de ese canal." : "Aparecerán en la pestaña de ese canal. Sin elegir, solo se ven en «Todos» hasta que chateen."}>
      <Select value={value} onChange={(e) => onChange(e.target.value)} className={obligatorio && !value ? "border-brand/50" : undefined}>
        <option value="">{obligatorio ? "Elige un canal…" : "Ninguna por ahora"}</option>
        {lineas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.displayIdentifier ?? l.name}
            {l.mode === "API" ? " · API" : l.mode === "COEXISTENCE" ? " · Coexistencia" : ""}
          </option>
        ))}
      </Select>
    </Field>
  );
}
