"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, Phone, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input, Label } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useContactMutations } from "../hooks/use-contacts";
import type { PersonGender } from "../types";

/** Opciones de género. «Desconocido» es no decir nada (no se guarda). */
const GENEROS: { valor: PersonGender | null; nombre: string }[] = [
  { valor: null, nombre: "Desconocido" },
  { valor: "FEMALE", nombre: "Femenino" },
  { valor: "MALE", nombre: "Masculino" },
  { valor: "OTHER", nombre: "Otro" },
];

const VACIO = { telefono: "", correo: "", nombre: "", apellidos: "", genero: null as PersonGender | null };

/** Etiqueta con «(opcional)» en pequeño, como en el diseño de referencia. */
function Campo({ etiqueta, htmlFor, children }: { etiqueta: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={htmlFor}>
        {etiqueta} <span className="text-xs font-normal text-muted">(Opcional)</span>
      </Label>
      {children}
    </div>
  );
}

/**
 * Ventana para añadir un contacto: teléfono, correo, nombre, apellidos y género. Todo es opcional salvo que hace falta
 * un teléfono o un correo (identifican a la persona y evitan duplicados). Si el teléfono o el correo ya son de una
 * persona, no se duplica: se abre la que ya existía. «Continuar» lleva a la ficha del contacto.
 */
export function NuevoContactoDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (abierto: boolean) => void }) {
  const router = useRouter();
  const { create } = useContactMutations();
  const [form, setForm] = useState(VACIO);
  const puedeContinuar = !!form.telefono.trim() || !!form.correo.trim();

  const cerrar = () => {
    setForm(VACIO);
    onOpenChange(false);
  };

  const continuar = () =>
    create.mutate(
      {
        phone: form.telefono.trim() || undefined,
        email: form.correo.trim() || undefined,
        firstName: form.nombre.trim() || undefined,
        lastName: form.apellidos.trim() || undefined,
        gender: form.genero ?? undefined,
      },
      {
        onSuccess: (r) => {
          cerrar();
          if (!r.created) toast("Ese contacto ya existía: se abrió su ficha");
          router.push(`/contactos/${r.personId}`);
        },
      },
    );

  return (
    <Dialog
      open={open}
      onOpenChange={(abierto) => (abierto ? onOpenChange(true) : cerrar())}
      title={
        <span className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
            <UserPlus className="size-5" />
          </span>
          Nuevo contacto
        </span>
      }
      description="Si el teléfono o el correo ya existen, se abre la misma persona (no se duplica)."
      footer={
        <>
          <Button variant="ghost" onClick={cerrar}>
            Cancelar
          </Button>
          <Button variant="primary" loading={create.isPending} disabled={!puedeContinuar} onClick={continuar}>
            Continuar
          </Button>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeContinuar && !create.isPending) continuar();
        }}
      >
        {/* Los botones están en el pie de la ventana, fuera del formulario: sin este, Enter no enviaría. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden />

        <div className="space-y-3 rounded-xl border border-border bg-surface-2/60 p-4">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Cómo contactarlo</p>
          <Campo etiqueta="Número de teléfono" htmlFor="nc-telefono">
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <Input id="nc-telefono" inputMode="tel" autoComplete="off" autoFocus value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} placeholder="300 123 4567" className="pl-9" />
            </div>
            <p className="mt-1 text-xs text-muted">Acepta +57, espacios o puntos.</p>
          </Campo>
          <Campo etiqueta="Dirección de email" htmlFor="nc-correo">
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <Input id="nc-correo" type="email" autoComplete="off" value={form.correo} onChange={(e) => setForm({ ...form, correo: e.target.value })} placeholder="nombre@correo.com" className="pl-9" />
            </div>
          </Campo>
          {puedeContinuar ? null : <p className="text-xs text-muted">Escribe al menos un teléfono o un correo para continuar.</p>}
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Quién es</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Nombre" htmlFor="nc-nombre">
              <Input id="nc-nombre" autoComplete="off" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} maxLength={60} />
            </Campo>
            <Campo etiqueta="Apellidos" htmlFor="nc-apellidos">
              <Input id="nc-apellidos" autoComplete="off" value={form.apellidos} onChange={(e) => setForm({ ...form, apellidos: e.target.value })} maxLength={60} />
            </Campo>
          </div>
          <div>
            <Label>Género</Label>
            <div role="radiogroup" aria-label="Género" className="flex flex-wrap gap-1.5">
              {GENEROS.map((g) => {
                const activo = form.genero === g.valor;
                return (
                  <button
                    key={g.nombre}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    onClick={() => setForm({ ...form, genero: g.valor })}
                    className={cn(
                      "h-8 rounded-full border px-3.5 text-[13px] font-medium transition",
                      activo ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground",
                    )}
                  >
                    {g.nombre}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
