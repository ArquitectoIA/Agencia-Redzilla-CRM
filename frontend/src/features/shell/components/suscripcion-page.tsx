"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Aviso, Card } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { refreshSession } from "@/lib/api/client";
import type { PagoDeSuscripcion } from "../api/billing.service";
import { HASTA_MS, usePagar, usePagoDeVuelta, useResumenDeCobro } from "../hooks/use-cobro";
import { useEstadoDelPlan } from "../hooks/use-estado-del-plan";
import { PRECIO_MENSUAL_COP, pesos } from "../planes";
import { UsoDelPlan } from "./uso-del-plan";
import { insigniaDePlan } from "./perfil-menu";
import { ESTILO_DEL_PLAN, PALABRA_DEL_PLAN } from "./plan-estado";

const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const enDias = (n: number) => (n <= 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`);
const PALABRA_DEL_PAGO: Record<PagoDeSuscripcion["status"], string> = { PENDING: "Pendiente", APPROVED: "Pagado", REJECTED: "No se pudo cobrar", MISMATCH: "En revisión" };

/** Comprobante de un pago aprobado: una tarjeta, nunca una tabla ancha. */
function Comprobante({ pago }: { pago: PagoDeSuscripcion }) {
  return (
    <li className="rounded-lg border border-border p-3 text-sm" data-testid="comprobante">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="font-semibold">{pesos(pago.amountCop)}</span>
        <span className="font-medium">{PALABRA_DEL_PAGO[pago.status]}</span>
      </div>
      <p className="mt-1 break-words text-[13px] text-muted">
        {pago.paidAt ? fechaLarga(pago.paidAt) : fechaLarga(pago.createdAt)}
        {pago.periodEnd ? ` · cubre hasta el ${fechaLarga(pago.periodEnd)}` : ""}
      </p>
      {pago.status !== "APPROVED" && pago.failureReason ? <p className="mt-1 break-words text-[13px] text-danger">{pago.failureReason}</p> : null}
    </li>
  );
}

/** Lo que se ve al volver de Bold: «Pago recibido» solo cuando el aviso firmado ya lo confirmó. */
export function VueltaDeBold({ id }: { id: string }) {
  const { data: pago, isError } = usePagoDeVuelta(id);
  const qc = useQueryClient();
  const [tarde, setTarde] = useState(false);
  const aprobado = pago?.status === "APPROVED";

  useEffect(() => {
    if (!aprobado) return;
    // La cuenta ya quedó activa en el servidor: se refresca para que el plan y la fecha se vean al instante.
    void refreshSession();
    void qc.invalidateQueries({ queryKey: ["billing"] });
  }, [aprobado, qc]);

  useEffect(() => {
    const t = setTimeout(() => setTarde(true), HASTA_MS);
    return () => clearTimeout(t);
  }, []);

  if (aprobado)
    return (
      <div role="status" className="max-w-xl space-y-1 rounded-xl border border-success/30 bg-success/10 px-3 py-3 text-[13px] text-foreground">
        <p className="flex items-center gap-2 text-base font-semibold"><CheckCircle2 className="size-5 text-success" aria-hidden /> Pago recibido</p>
        <p>Tu cuenta quedó activa{pago?.periodEnd ? ` hasta el ${fechaLarga(pago.periodEnd)}` : " por un mes"}. Abajo está tu comprobante.</p>
      </div>
    );
  if (pago?.status === "REJECTED" || pago?.status === "MISMATCH")
    return <Aviso tone="danger" className="max-w-xl">{pago.status === "REJECTED" ? "Bold no pudo cobrar el pago. No se te descontó nada de la cuenta: inténtalo de nuevo con «Pagar»." : "Recibimos el pago, pero el valor no coincide. Escríbenos y lo resolvemos."}</Aviso>;
  if (isError) return <Aviso tone="warning" className="max-w-xl">No encontramos ese pago. Si ya pagaste, tu cuenta se activa sola en unos minutos.</Aviso>;
  return (
    <Aviso tone="info" className="max-w-xl">
      <div role="status" className="flex items-start gap-2">
        <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
        <span>{tarde ? "Bold todavía no nos confirma el pago. No lo repitas: tu cuenta se activa sola cuando llegue la confirmación." : "Confirmando tu pago con Bold…"}</span>
      </div>
    </Aviso>
  );
}

/** Suscripción de la cuenta: plan, precio en COP, estado y fecha de renovación. Con la cuenta suspendida es la única pantalla a la que se puede entrar. */
export function SuscripcionPage() {
  const cuenta = useActiveAccount();
  const { estado, dias, venceEl, bloqueada } = useEstadoDelPlan();
  const insignia = insigniaDePlan(cuenta?.plan);
  const resumen = useResumenDeCobro();
  const pagar = usePagar();
  const vuelta = useSearchParams().get("pago");

  // A6 · El precio es el del plan de la cuenta. Mientras carga se muestra el del Básico; si el plan no tiene precio definido (null) no se puede pagar.
  const precio = resumen.data ? resumen.data.precioMensualCop : (PRECIO_MENSUAL_COP.Básico ?? null);
  const sinPrecio = precio === null;
  const aviso =
    estado === "suspendido"
      ? cuenta?.plan && cuenta.plan.toLowerCase() === "demo"
        ? "Tu prueba gratuita terminó. Realiza el pago para entrar a la bandeja y seguir usando el CRM."
        : "Tu cuenta está suspendida por falta de pago. Realiza el pago para volver a entrar a la bandeja y seguir usando el CRM."
      : estado === "demo"
        ? `Estás en la prueba gratuita${dias !== null ? `: termina ${enDias(dias)}` : ""}. Paga antes de que termine para no perder el acceso.`
        : estado === "vence"
          ? `Tu plan se renueva ${enDias(dias ?? 0)}. Paga a tiempo: ese día la cuenta se bloquea si no hay pago.`
          : null;
  const comprobantes = resumen.data?.pagos ?? [];
  const ultimoFallo = comprobantes[0]?.status === "REJECTED" && !vuelta;

  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Suscripción" description={cuenta?.name} />
      {vuelta ? <VueltaDeBold id={vuelta} /> : null}
      {aviso && !vuelta ? <Aviso tone={estado === "activo" ? "info" : estado === "vence" ? "warning" : "danger"}>{aviso}</Aviso> : null}
      {ultimoFallo ? <Aviso tone="danger">Tu último cobro no se pudo completar. Vuelve a intentarlo con «Pagar»; si el problema sigue, escríbenos.</Aviso> : null}
      <Card className="max-w-xl space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] text-muted">Plan</p>
            <p className="flex flex-wrap items-center gap-2 text-xl font-semibold">
              {cuenta?.plan}
              {insignia ? <span className="rounded-md border-2 border-brand/50 px-1.5 py-0.5 text-[11px] font-bold text-brand">{insignia}</span> : null}
            </p>
          </div>
          <span className={`rounded-md border px-2 py-0.5 text-[13px] font-semibold ${ESTILO_DEL_PLAN[estado]}`}>{PALABRA_DEL_PLAN[estado]}</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-[12px] text-muted">Precio mensual (COP)</p>
            <p className="text-lg font-semibold" data-testid="precio-mensual">{sinPrecio ? "Precio por definir" : pesos(precio)} {sinPrecio ? null : <span className="text-[13px] font-normal text-muted">al mes</span>}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted">{estado === "demo" || (estado === "suspendido" && cuenta?.plan?.toLowerCase() === "demo") ? "La prueba termina" : "Fecha de renovación"}</p>
            <p className="font-medium">{venceEl ? fechaLarga(venceEl) : "Sin fecha: tu plan está al día"}</p>
          </div>
        </div>
        <div className="space-y-2">
          <Button variant="primary" size="lg" className="min-h-11 w-full sm:w-auto" onClick={() => pagar.mutate()} loading={pagar.isPending} disabled={sinPrecio}>
            <CreditCard /> {sinPrecio ? "Precio por definir" : `Pagar ${pesos(precio)}`}
          </Button>
          {pagar.isError ? <Aviso tone="danger">{pagar.error.message}</Aviso> : null}
          <p className="text-[12px] text-muted">El pago se hace en la página segura de Bold, desde tu celular o tu computador. Al terminar, tu cuenta se activa sola por un mes{bloqueada ? " y se levanta la suspensión" : ""}. Cada mes Bold vuelve a cobrar; si un cobro falla, te avisamos aquí.</p>
        </div>
      </Card>
      <UsoDelPlan />
      {comprobantes.length ? (
        <section className="max-w-xl space-y-2" aria-labelledby="titulo-comprobantes">
          <h2 id="titulo-comprobantes" className="text-sm font-semibold">Tus comprobantes</h2>
          <ul className="space-y-2">{comprobantes.map((p) => <Comprobante key={p.id} pago={p} />)}</ul>
        </section>
      ) : null}
    </PageContainer>
  );
}
