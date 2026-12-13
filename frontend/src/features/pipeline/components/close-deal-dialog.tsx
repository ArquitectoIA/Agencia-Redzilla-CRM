"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatMoney } from "@/lib/format";
import { useLostReasons } from "../hooks/use-pipeline";

/**
 * Cierre de una venta: Ganado pide el valor; Perdido pide el motivo de una lista
 * y, si es «Otro», una explicación (prevención de errores).
 */
export function CloseDealDialog({
  open,
  onOpenChange,
  kind,
  initialValue,
  onConfirm,
  loading,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  kind: "WON" | "LOST";
  initialValue?: number;
  onConfirm: (v: { value?: number; lostReason?: string; lostNote?: string }) => void;
  loading?: boolean;
}) {
  const account = useActiveAccount();
  const { data: reasons } = useLostReasons();
  const [value, setValue] = useState(initialValue ? String(initialValue) : "");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const numeric = Number(value.replace(/[^\d]/g, ""));
  const valid = kind === "WON" ? numeric > 0 : !!reason && (reason !== "Otro" || note.trim().length > 2);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      // En celular sube desde abajo y todo lo que se toca mide 44 px.
      className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:animate-slide-up max-sm:[&_button]:inline-flex max-sm:[&_button]:items-center max-sm:[&_button]:justify-center max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11 max-sm:[&_select]:min-h-11 max-sm:[&_input]:min-h-11"
      title={kind === "WON" ? "🎉 ¡Venta ganada!" : "Marcar como perdida"}
      description={kind === "WON" ? "Confirma el valor de la venta. Se reportará a los anuncios cuando el pago quede confirmado." : "El motivo ayuda a entender dónde se pierde la venta."}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant={kind === "WON" ? "primary" : "danger"}
            disabled={!valid}
            loading={loading}
            onClick={() => onConfirm(kind === "WON" ? { value: numeric } : { lostReason: reason, lostNote: note || undefined })}
          >
            {kind === "WON" ? "Registrar venta" : "Marcar perdida"}
          </Button>
        </>
      }
    >
      {kind === "WON" ? (
        <Field label={`Valor (${account?.currency ?? "COP"})`} hint={numeric ? formatMoney(numeric, account?.currency) : "Escribe el valor total de la venta"}>
          <Input inputMode="numeric" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="450.000" />
        </Field>
      ) : (
        <div className="space-y-3">
          <Field label="Motivo">
            <Select value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Elige un motivo</option>
              {reasons?.map((r) => (
                <option key={r.id} value={r.label}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          {reason === "Otro" ? (
            <Field label="Explicación">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="¿Qué pasó?" />
            </Field>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
