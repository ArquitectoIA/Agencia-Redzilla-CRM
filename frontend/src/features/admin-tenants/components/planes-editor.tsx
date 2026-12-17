"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Field, Input, Skeleton } from "@/components/ui/primitives";
import { pesos } from "@/features/shell/planes";
import type { PlanDelCatalogo } from "../api/admin.service";
import { useAdminMutations, usePlanes } from "../hooks/use-admin";

/** Los mismos topes que valida el servidor (plan-catalog.schemas.ts). */
const RANGOS = { maxChannels: [1, 1000], maxUsers: [1, 10_000], maxActiveContacts: [1, 10_000_000], precio: [1000, 100_000_000] } as const;

const aNumero = (texto: string) => (/^\d+$/.test(texto.trim()) ? Number(texto.trim()) : null);
const dentro = (n: number | null, [min, max]: readonly [number, number]) => n !== null && n >= min && n <= max;

/** Un plan: precio y tres topes. Los campos son números (abren el teclado numérico) y el botón se enciende solo si todo es válido y cambió algo. */
function PlanForm({ plan }: { plan: PlanDelCatalogo }) {
  const { savePlan } = useAdminMutations();
  const [canales, setCanales] = useState(String(plan.maxChannels));
  const [personas, setPersonas] = useState(String(plan.maxUsers));
  const [contactos, setContactos] = useState(String(plan.maxActiveContacts));
  const [precio, setPrecio] = useState(plan.monthlyPriceCop === null ? "" : String(plan.monthlyPriceCop));

  const n = { canales: aNumero(canales), personas: aNumero(personas), contactos: aNumero(contactos), precio: aNumero(precio) };
  // Precio vacío = «por definir»: el plan no se puede cobrar hasta que tenga uno.
  const precioValido = precio.trim() === "" || dentro(n.precio, RANGOS.precio);
  const valido = dentro(n.canales, RANGOS.maxChannels) && dentro(n.personas, RANGOS.maxUsers) && dentro(n.contactos, RANGOS.maxActiveContacts) && precioValido;
  const nuevoPrecio = precio.trim() === "" ? null : n.precio;
  const cambio = n.canales !== plan.maxChannels || n.personas !== plan.maxUsers || n.contactos !== plan.maxActiveContacts || nuevoPrecio !== plan.monthlyPriceCop;

  return (
    <li data-testid="plan-editable" className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valido && cambio && !savePlan.isPending) {
            savePlan.mutate({ plan: plan.plan, datos: { maxChannels: n.canales!, maxUsers: n.personas!, maxActiveContacts: n.contactos!, monthlyPriceCop: nuevoPrecio } });
          }
        }}
      >
        <h4 className="font-display text-base font-bold">{plan.plan}</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Precio mensual (COP)" hint={precio.trim() === "" ? "Vacío = por definir: ese plan no se puede cobrar" : n.precio !== null ? `${pesos(n.precio)} al mes` : undefined} className="sm:col-span-2">
            <Input aria-label={`Precio mensual del plan ${plan.plan}`} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" className="h-11 text-base" value={precio} onChange={(e) => setPrecio(e.target.value)} aria-invalid={!precioValido} />
          </Field>
          <Field label="Números de WhatsApp">
            <Input aria-label={`Números de WhatsApp del plan ${plan.plan}`} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" className="h-11 text-base" value={canales} onChange={(e) => setCanales(e.target.value)} aria-invalid={!dentro(n.canales, RANGOS.maxChannels)} />
          </Field>
          <Field label="Personas del equipo">
            <Input aria-label={`Personas del equipo del plan ${plan.plan}`} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" className="h-11 text-base" value={personas} onChange={(e) => setPersonas(e.target.value)} aria-invalid={!dentro(n.personas, RANGOS.maxUsers)} />
          </Field>
          <Field label="Contactos activos" className="sm:col-span-2">
            <Input aria-label={`Contactos activos del plan ${plan.plan}`} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" className="h-11 text-base" value={contactos} onChange={(e) => setContactos(e.target.value)} aria-invalid={!dentro(n.contactos, RANGOS.maxActiveContacts)} />
          </Field>
        </div>
        {!valido ? <p className="text-[13px] text-danger">Revisa los números: sin puntos ni letras, y dentro de lo permitido (el precio, desde $ 1.000).</p> : null}
        <Button type="submit" variant="primary" className="h-11 w-full sm:w-auto" disabled={!valido || !cambio} loading={savePlan.isPending} aria-label={`Guardar plan ${plan.plan}`}>
          Guardar plan
        </Button>
      </form>
    </li>
  );
}

/**
 * A6 · Precio mensual y límites de cada plan. Los límites son los de A5 (`PlanLimit`); el precio es el que cobra «Pagar».
 * El tope diario de IA no se edita aquí: está en «IA de la plataforma». Una columna en celular, dos desde 768 px.
 */
export function PlanesEditor() {
  const { data: planes, isPending } = usePlanes();
  return (
    <Card>
      <CardHeader title="Planes" description="Precio mensual y límites de cada plan. Los cambios valen para todas las empresas de ese plan." />
      <div className="p-4 sm:p-5">
        {isPending ? (
          <Skeleton className="h-40" />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2" aria-label="Planes">
            {planes?.map((p) => (
              // La llave lleva lo guardado: al guardar, el formulario arranca de nuevo con los valores del servidor.
              <PlanForm key={`${p.plan}-${p.maxChannels}-${p.maxUsers}-${p.maxActiveContacts}-${p.monthlyPriceCop}`} plan={p} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
