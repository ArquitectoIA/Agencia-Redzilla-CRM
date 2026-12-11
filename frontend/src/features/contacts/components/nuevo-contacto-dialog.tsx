"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, Phone, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input, Label } from "@/components/ui/primitives";
import { useContactMutations, useContactStats } from "../hooks/use-contacts";
import { LineaCarga } from "./linea-carga";

const VACIO = { telefono: "", correo: "", nombre: "", apellidos: "", linea: "" };

/** Etiqueta con «(Obligatorio)» u «(Opcional)» en pequeño. */
function Campo({ etiqueta, htmlFor, obligatorio = false, children }: { etiqueta: string; htmlFor?: string; obligatorio?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={htmlFor}>
        {etiqueta} <span className="text-xs font-normal text-muted">({obligatorio ? "Obligatorio" : "Opcional"})</span>
      </Label>
      {children}
    </div>
  );
}

/**
 * Ventana para añadir un contacto: celular (obligatorio), correo, nombre y apellidos, y la línea cuando la cuenta tiene más de una.
 * Si el celular o el correo ya son de una persona, no se duplica: se abre la que ya existía. «Continuar» lleva a la ficha.
 */
export function NuevoContactoDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (abierto: boolean) => void }) {
  const router = useRouter();
  const { create } = useContactMutations();
  const [form, setForm] = useState(VACIO);
  const { data: stats } = useContactStats("");
  const lineas = stats?.channels ?? [];
  const variasLineas = lineas.length > 1;
  // Con una sola línea no se pregunta: el contacto queda en ella.
  const lineaElegida = variasLineas ? form.linea : (lineas[0]?.id ?? "");
  const puedeContinuar = !!form.telefono.trim() && (!variasLineas || !!form.linea);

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
        channelId: lineaElegida || undefined,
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
          <span className="grid size-10 place-items-center rounded-lg bg-surface-2 text-muted">
            <UserPlus className="size-5" />
          </span>
          Nuevo contacto
        </span>
      }
      description="Si el celular o el correo ya existen, no se realizará duplicidad en la base de datos."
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

        <Campo etiqueta="Número de celular" htmlFor="nc-telefono" obligatorio>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Nombre" htmlFor="nc-nombre">
            <Input id="nc-nombre" autoComplete="off" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} maxLength={60} />
          </Campo>
          <Campo etiqueta="Apellidos" htmlFor="nc-apellidos">
            <Input id="nc-apellidos" autoComplete="off" value={form.apellidos} onChange={(e) => setForm({ ...form, apellidos: e.target.value })} maxLength={60} />
          </Campo>
        </div>
        {variasLineas ? <LineaCarga value={form.linea} onChange={(v) => setForm({ ...form, linea: v })} obligatorio /> : null}
      </form>
    </Dialog>
  );
}
