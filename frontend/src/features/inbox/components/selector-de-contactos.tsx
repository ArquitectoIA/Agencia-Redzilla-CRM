"use client";

import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { useContacts } from "@/features/contacts/hooks/use-contacts";
import type { ContactListItem } from "@/features/contacts/types";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";

/** El dato con el que se reconoce al contacto cuando no tiene nombre (o debajo del nombre): su teléfono o su correo. */
export function datoDelContacto(c: Pick<ContactListItem, "identifiers">): string | null {
  const d = c.identifiers[0];
  if (!d) return null;
  return d.type === "PHONE" ? formatPhone(d.value) : d.value;
}

export function nombreDelContacto(c: Pick<ContactListItem, "name" | "identifiers">): string {
  return c.name?.trim() || datoDelContacto(c) || "Sin nombre";
}

/**
 * Elegir contactos con buscador: se busca por nombre, teléfono o correo y se marcan con casillas. Lo elegido se recuerda
 * aunque cambie la búsqueda y se ve arriba en fichas que se pueden quitar.
 */
export function SelectorDeContactos({ elegidos, onChange }: { elegidos: ReadonlyMap<string, string>; onChange: (siguiente: Map<string, string>) => void }) {
  const [busqueda, setBusqueda] = useState("");
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useContacts({ search: busqueda.trim() || undefined });
  const contactos = data?.pages.flatMap((p) => p.items) ?? [];

  function alternar(c: ContactListItem) {
    const siguiente = new Map(elegidos);
    if (siguiente.has(c.id)) siguiente.delete(c.id);
    else siguiente.set(c.id, nombreDelContacto(c));
    onChange(siguiente);
  }

  return (
    <div className="space-y-2">
      {elegidos.size > 0 ? (
        <ul aria-label="Contactos elegidos" className="flex flex-wrap gap-1.5">
          {[...elegidos].map(([id, nombre]) => (
            <li key={id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-soft py-0.5 pr-1 pl-2.5 text-xs font-medium text-brand">
              <span className="truncate">{nombre}</span>
              <button
                type="button"
                aria-label={`Quitar a ${nombre}`}
                onClick={() => {
                  const siguiente = new Map(elegidos);
                  siguiente.delete(id);
                  onChange(siguiente);
                }}
                className="grid size-4 shrink-0 place-items-center rounded-full hover:bg-brand/15"
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input aria-label="Buscar contacto" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, teléfono o correo" className="pl-9" />
      </div>
      {isPending ? (
        <p className="py-3 text-sm text-muted">Cargando…</p>
      ) : isError ? (
        <p className="py-3 text-sm text-danger">No se pudieron cargar los contactos.</p>
      ) : contactos.length === 0 ? (
        <p className="py-3 text-center text-sm text-muted">No hay contactos que coincidan.</p>
      ) : (
        <ul aria-label="Contactos" className="-mx-1 max-h-56 space-y-0.5 overflow-y-auto px-1">
          {contactos.map((c) => {
            const puesto = elegidos.has(c.id);
            const dato = datoDelContacto(c);
            return (
              <li key={c.id}>
                <button type="button" role="checkbox" aria-checked={puesto} aria-label={nombreDelContacto(c)} onClick={() => alternar(c)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{nombreDelContacto(c)}</span>
                    {dato && c.name?.trim() ? <span className="block truncate text-xs text-muted">{dato}</span> : null}
                  </span>
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition", puesto ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2")}>{puesto ? <Check className="size-4" strokeWidth={3} /> : null}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {hasNextPage ? (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
          Ver más contactos
        </Button>
      ) : null}
    </div>
  );
}
