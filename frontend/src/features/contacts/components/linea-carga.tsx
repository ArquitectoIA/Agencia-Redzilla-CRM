"use client";

import { Field, Select } from "@/components/ui/primitives";
import { useContactStats } from "../hooks/use-contacts";

/** «¿A qué línea van?»: los contactos quedan en la pestaña de ese número o cuenta aunque aún no hayan chateado. */
export function LineaCarga({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useContactStats("");
  const lineas = data?.channels ?? [];
  if (lineas.length === 0) return null;
  return (
    <Field label="¿A qué línea van estos contactos?" hint="Aparecerán en la pestaña de esa línea. Sin elegir, solo se ven en «Todos» hasta que chateen.">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Ninguna por ahora</option>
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
