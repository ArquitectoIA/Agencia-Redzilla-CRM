"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import type { AdminAccount } from "../api/admin.service";
import { useAdminMutations } from "../hooks/use-admin";
import { fechaCorta } from "./estado-de-cuenta";

export type TipoDeAccion = "extender" | "activar" | "suspender";

/** Mínimo de letras del motivo: el servidor pide lo mismo (tenancy.schemas.ts). */
export const MOTIVO_MINIMO = 5;

/**
 * La fecha que ya viene escrita en «Activar»: si la cuenta tiene una fecha por llegar se parte de esa (no se acorta lo pagado sin querer);
 * si no, un mes después de hoy.
 */
function fechaInicial(planVenceEl: string | null) {
  if (planVenceEl && new Date(planVenceEl).getTime() > Date.now()) return planVenceEl.slice(0, 10);
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

const TITULO: Record<TipoDeAccion, string> = { extender: "Extender la prueba", activar: "Activar empresa", suspender: "Suspender empresa" };
const BOTON: Record<TipoDeAccion, string> = { extender: "Extender prueba", activar: "Activar", suspender: "Suspender" };

/**
 * A6 · Ventana de las tres acciones del equipo sobre una empresa. Todas piden el motivo, que queda en la auditoría con quién lo hizo.
 * En celular sube desde abajo; el botón principal queda pegado al borde de la ventana, así se ve aunque el teclado esté abierto.
 */
export function AccionDeCuenta({ tipo, cuenta, onClose }: { tipo: TipoDeAccion; cuenta: AdminAccount; onClose: () => void }) {
  const { suspend, extendTrial, activate } = useAdminMutations();
  const [motivo, setMotivo] = useState("");
  const [dias, setDias] = useState("5");
  const [hasta, setHasta] = useState(() => fechaInicial(cuenta.planVenceEl));
  // El momento en que se abrió la ventana: no se llama a Date.now() al pintar.
  const [abiertaEn] = useState(() => Date.now());

  // Si la fecha escrita es anterior a la que ya tiene por llegar, se acorta lo que la cuenta ya pagó: se avisa antes de confirmar.
  const vigenteHasta = cuenta.planVenceEl && new Date(cuenta.planVenceEl).getTime() > abiertaEn ? cuenta.planVenceEl.slice(0, 10) : null;
  const acorta = tipo === "activar" && !!hasta && !!vigenteHasta && hasta < vigenteHasta;
  const diasNumero = Number(dias);
  const diasValidos = Number.isInteger(diasNumero) && diasNumero >= 1 && diasNumero <= 30;
  const motivoValido = motivo.trim().length >= MOTIVO_MINIMO;
  const listo = motivoValido && (tipo !== "extender" || diasValidos) && (tipo !== "activar" || !!hasta);
  const trabajando = suspend.isPending || extendTrial.isPending || activate.isPending;

  function confirmar() {
    const m = motivo.trim();
    const opciones = { onSuccess: onClose };
    if (tipo === "suspender") suspend.mutate({ id: cuenta.id, motivo: m }, opciones);
    else if (tipo === "extender") extendTrial.mutate({ id: cuenta.id, dias: diasNumero, motivo: m }, opciones);
    else activate.mutate({ id: cuenta.id, hasta, motivo: m }, opciones);
  }

  const descripcion =
    tipo === "suspender"
      ? `«${cuenta.name}» perderá el acceso a la app y a la API hasta que la actives de nuevo.`
      : tipo === "extender"
        ? `«${cuenta.name}» ${cuenta.planVenceEl && cuenta.estado === "EN_PRUEBA" ? `tiene prueba hasta el ${fechaCorta(cuenta.planVenceEl)}. Los días se suman desde ahí.` : "ya no tiene prueba vigente. Los días cuentan desde hoy."}`
        : `«${cuenta.name}» queda activa y al día hasta la fecha que escribas.`;

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={TITULO[tipo]}
      description={descripcion}
      className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[85dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (listo && !trabajando) confirmar();
        }}
      >
        {tipo === "extender" ? (
          <Field label="Días que se suman" hint="De 1 a 30">
            <Input aria-label="Días que se suman" type="number" inputMode="numeric" min={1} max={30} step={1} className="h-11 text-base" value={dias} onChange={(e) => setDias(e.target.value)} />
          </Field>
        ) : null}
        {tipo === "activar" ? (
          <Field label="Activa hasta" hint="Fecha de renovación: el día que llegue sin pago, la cuenta se bloquea.">
            <Input aria-label="Activa hasta" type="date" className="h-11 text-base" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </Field>
        ) : null}
        {acorta ? (
          <p role="note" data-testid="aviso-acorta" className="rounded-lg bg-warning/10 px-3 py-2 text-[13px] text-foreground">
            Esa fecha es anterior a la que la cuenta ya tiene ({fechaCorta(cuenta.planVenceEl)}): acortas lo que ya pagó. Si es lo que quieres, explícalo en el motivo.
          </p>
        ) : null}
        <Field label="Motivo" hint={`Queda en la auditoría con tu nombre. Mínimo ${MOTIVO_MINIMO} letras.`}>
          <Textarea aria-label="Motivo" className="text-base" rows={3} maxLength={300} enterKeyHint="done" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: pagó por transferencia el 12 de enero" />
        </Field>
        {/* Pegado al borde de la ventana: con el teclado abierto el botón principal no se pierde al desplazar. */}
        <div className="sticky bottom-0 -mx-6 -mb-4 flex flex-col-reverse gap-2 border-t border-border bg-surface px-6 py-3 sm:flex-row sm:justify-end">
          <Button type="button" className="h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant={tipo === "suspender" ? "danger" : "primary"} className="h-11" disabled={!listo} loading={trabajando}>
            {BOTON[tipo]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
