"use client";

import { useState } from "react";
import { AlertTriangle, CalendarClock, Check, CreditCard, Pause, Pencil, Play, Plus, Receipt, Trash2, Undo2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Card, CardHeader, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { useMemberMap } from "@/features/team/hooks/use-team";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBilling, useBillingMutations } from "../hooks/use-billing";
import { EstadoCobro, type EstadoSemaforo } from "./estado-cobro";
import { BILLING_INTERVALS, type BillingPlan, type BillingState } from "../types";

/** «AAAA-MM-DD» en palabras: «15 dic 2026». Es un día del calendario, no un instante: no se corre por la zona horaria. */
export const fechaCorta = (ymd: string) => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

const TONO: Record<BillingState, string> = {
  PAID_UP: "bg-emerald-500/10 text-emerald-700",
  DUE_SOON: "bg-amber-400/15 text-amber-700",
  DUE_TODAY: "bg-brand/10 text-brand",
  OVERDUE: "bg-danger/10 text-danger",
};

/** La frase del estado de un cobro: «Vencido hace 3 días», «Vence hoy», «Vence en 2 días» o «Pagado». */
export function frase(p: Pick<BillingPlan, "state" | "daysToDue" | "active">, conPagos = true): string {
  if (!p.active) return "En pausa";
  const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
  if (p.state === "OVERDUE") return `Vencido hace ${dias(Math.abs(p.daysToDue))}`;
  if (p.state === "DUE_TODAY") return "Vence hoy";
  if (p.state === "DUE_SOON") return `Vence en ${dias(p.daysToDue)}`;
  // «Pagado» solo si ya se anotó algún pago de este cobro; uno recién creado está simplemente al corriente.
  return conPagos ? "Pagado" : "Al corriente";
}

const periodicidad = (n: number) => BILLING_INTERVALS.find((i) => i.value === n)?.label ?? `Cada ${n} meses`;

/**
 * «Pagos y cobros» de la hoja de vida: los cobros recurrentes del cliente (suscripciones o mensualidades) con su fecha de corte,
 * lo que debe hoy, el aviso cuando se vence y los pagos recibidos.
 */
export function PagosCobros({ personId, puedeEditar, puedeGestionar }: { personId: string; puedeEditar: boolean; puedeGestionar: boolean }) {
  const { data, isPending, isError } = useBilling(personId);
  const m = useBillingMutations(personId);
  const miembros = useMemberMap();
  const [editando, setEditando] = useState<BillingPlan | "nuevo" | null>(null);
  const [pagando, setPagando] = useState<BillingPlan | null>(null);
  const [verTodos, setVerTodos] = useState(false);

  if (isPending) return <Skeleton className="h-48 rounded-2xl" />;
  if (isError || !data) return <p className="text-sm text-danger">No se pudieron cargar los pagos y cobros.</p>;

  const monedas = Object.entries(data.pending);
  const debe = monedas.length > 0;
  const activos = data.plans.filter((p) => p.active);
  const semaforo: EstadoSemaforo = debe || activos.some((p) => p.state === "OVERDUE" || p.state === "DUE_TODAY") ? "rojo" : activos.some((p) => p.state === "DUE_SOON") ? "amarillo" : "verde";
  // Lo que se muestra grande: vencido = lo que se debe; por vencer = lo que toca pagar; pagado = $0.
  const porVencer: Record<string, number> = {};
  for (const p of activos) if (p.state === "DUE_SOON") porVencer[p.currency] = Math.round(((porVencer[p.currency] ?? 0) + p.amount) * 100) / 100;
  // Por moneda: si hay deuda vencida se muestra esa; si no, lo que toca pagar pronto. Así no se pierde ninguna.
  const mostrado: Record<string, number> = { ...porVencer, ...data.pending };
  const aMostrar = Object.entries(mostrado);
  const monedaBase = data.plans[0]?.currency ?? "COP";
  const pagos = verTodos ? data.payments : data.payments.slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Saldo pendiente: lo primero que se necesita saber */}
      <Card className={cn("flex flex-wrap items-center gap-4 p-5", semaforo === "rojo" ? "border-danger/30" : "")}>
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
          <Wallet className="size-5" aria-hidden />
        </span>
        <div className="min-w-[10rem] flex-1">
          <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">Saldo pendiente</p>
          <p className={cn("text-2xl font-bold tabular-nums", semaforo === "rojo" && "text-danger")}>
            {aMostrar.length ? aMostrar.map(([c, v]) => formatMoney(v, c)).join(" + ") : formatMoney(0, monedaBase)}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted">
            <EstadoCobro estado={semaforo} className="text-[12.5px]" />
            <span aria-hidden>·</span>
            <span>{debe ? "Vencido: lo que falta por pagar." : semaforo === "amarillo" ? "A pagar: vence en los próximos días." : data.plans.length ? "No debe nada por ahora." : "Agrega una suscripción o mensualidad con su fecha de corte."}</span>
          </p>
        </div>
        {puedeEditar ? (
          <Button variant="primary" className="w-full @md:w-auto" onClick={() => setEditando("nuevo")}>
            <Plus /> Agregar cobro
          </Button>
        ) : null}
      </Card>

      {data.plans.length > 0 ? (
        <Card>
          <CardHeader title="Cobros" description="Suscripciones y mensualidades con su fecha de corte" />
          <ul className="space-y-2 p-3">
            {data.plans.map((p) => (
              <li key={p.id} className={cn("rounded-xl border px-3.5 py-3", p.active ? "border-border" : "border-dashed border-border opacity-80")}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold">{p.name}</p>
                    <p className="text-[12.5px] text-muted">
                      {formatMoney(p.amount, p.currency)} · {periodicidad(p.everyMonths).toLowerCase()} · corte el {p.dueDay}
                    </p>
                  </div>
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold", p.active ? TONO[p.state] : "bg-surface-2 text-muted")}>
                    {p.active && p.state === "OVERDUE" ? <AlertTriangle className="size-3.5" aria-hidden /> : <CalendarClock className="size-3.5" aria-hidden />}
                    {frase(p, data.payments.some((x) => x.planId === p.id))}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="text-[12.5px] text-muted">
                    Próximo corte: <b className="font-semibold text-foreground">{fechaCorta(p.nextDue)}</b>
                    {p.pending > 0 ? (
                      <>
                        {" "}
                        · Debe <b className="font-semibold text-danger">{formatMoney(p.pending, p.currency)}</b> ({p.overdueCycles} {p.overdueCycles === 1 ? "periodo" : "periodos"})
                      </>
                    ) : null}
                  </p>
                  {puedeEditar ? (
                    <div className="ml-auto flex items-center gap-1">
                      {p.active ? (
                        <Button size="sm" variant={p.pending > 0 ? "primary" : "secondary"} onClick={() => setPagando(p)}>
                          <Receipt /> Registrar pago
                        </Button>
                      ) : null}
                      <Button size="sm" variant="ghost" onClick={() => setEditando(p)} aria-label={`Editar ${p.name}`} title="Editar">
                        <Pencil />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => m.update.mutate({ planId: p.id, active: !p.active })} aria-label={p.active ? `Pausar ${p.name}` : `Reanudar ${p.name}`} title={p.active ? "Pausar" : "Reanudar"}>
                        {p.active ? <Pause /> : <Play />}
                      </Button>
                      {puedeGestionar ? (
                        <Button size="sm" variant="ghost" onClick={() => confirm(`¿Quitar el cobro «${p.name}»? Los pagos ya anotados se conservan.`) && m.remove.mutate(p.id)} aria-label={`Quitar ${p.name}`} title="Quitar">
                          <Trash2 />
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {p.notes ? <p className="mt-1.5 text-[12.5px] text-muted">{p.notes}</p> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Pagos recibidos" description="Cada pago cubre uno o más periodos y corre la fecha de corte" />
        <div className="p-3">
          {data.payments.length === 0 ? (
            <p className="flex items-center gap-2 px-2 py-4 text-sm text-muted">
              <CreditCard className="size-4" aria-hidden /> Todavía no hay pagos anotados.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {pagos.map((x, i) => {
                const plan = data.plans.find((p) => p.id === x.planId);
                // Solo el último pago de cada cobro se puede deshacer.
                const ultimo = !!x.planId && data.payments.find((y) => y.planId === x.planId)?.id === x.id;
                return (
                  <li key={x.id} className="flex items-center gap-3 px-2 py-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
                      <Check className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold">
                        {formatMoney(x.amount, x.currency)} <span className="font-normal text-muted">· {plan?.name ?? "Cobro quitado"}{x.cycles > 1 ? ` · ${x.cycles} periodos` : ""}</span>
                      </p>
                      <p className="text-[12px] text-muted">
                        {fechaCorta(x.paidAt.slice(0, 10))}
                        {x.recordedById ? ` · lo anotó ${miembros.get(x.recordedById)?.name ?? "alguien del equipo"}` : ""}
                        {x.note ? ` · ${x.note}` : ""}
                      </p>
                    </div>
                    {puedeGestionar && ultimo && i < 50 ? (
                      <Button size="sm" variant="ghost" onClick={() => confirm("¿Deshacer este pago? La fecha de corte vuelve al periodo anterior.") && m.undo.mutate(x.id)} aria-label="Deshacer pago" title="Deshacer pago">
                        <Undo2 />
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {data.payments.length > 5 ? (
            <button type="button" onClick={() => setVerTodos((v) => !v)} className="mt-1 cursor-pointer px-2 py-1 text-[13px] font-medium text-brand hover:underline">
              {verTodos ? "Ver menos" : `Ver todos (${data.payments.length})`}
            </button>
          ) : null}
        </div>
      </Card>

      {editando ? <PlanDialog key={editando === "nuevo" ? "nuevo" : editando.id} plan={editando === "nuevo" ? null : editando} hoy={data.today} onClose={() => setEditando(null)} personId={personId} /> : null}
      {pagando ? <PagoDialog key={pagando.id} plan={pagando} hoy={data.today} onClose={() => setPagando(null)} personId={personId} /> : null}
    </div>
  );
}

function PlanDialog({ plan, hoy, onClose, personId }: { plan: BillingPlan | null; hoy: string; onClose: () => void; personId: string }) {
  const m = useBillingMutations(personId);
  const [nombre, setNombre] = useState(plan?.name ?? "");
  const [valor, setValor] = useState(plan ? String(plan.amount) : "");
  const [cada, setCada] = useState(plan?.everyMonths ?? 1);
  const [corte, setCorte] = useState(plan?.nextDue ?? hoy);
  const [notas, setNotas] = useState(plan?.notes ?? "");
  const monto = Number(valor.replace(/[^\d.]/g, ""));
  const valido = nombre.trim().length > 0 && monto > 0 && /^\d{4}-\d{2}-\d{2}$/.test(corte);
  const ocupado = m.create.isPending || m.update.isPending;

  function guardar() {
    const cuerpo = { name: nombre.trim(), amount: monto, everyMonths: cada, nextDue: corte, notes: notas.trim() };
    if (plan) m.update.mutate({ planId: plan.id, ...cuerpo }, { onSuccess: onClose });
    else m.create.mutate(cuerpo, { onSuccess: onClose });
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      brand
      icon={<CreditCard className="size-6" aria-hidden />}
      title={plan ? "Editar cobro" : "Agregar cobro"}
      description="Una suscripción o mensualidad con su fecha de corte."
      className="max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={guardar} loading={ocupado} disabled={!valido}>
            {plan ? "Guardar cambios" : "Agregar cobro"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nombre del cobro *">
          <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} placeholder="Ej. Plan mensual, Arriendo, Mantenimiento" autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor *">
            <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="150.000" />
          </Field>
          <Field label="Se cobra">
            <Select value={String(cada)} onChange={(e) => setCada(Number(e.target.value))}>
              {BILLING_INTERVALS.map((i) => (
                <option key={i.value} value={i.value}>
                  {i.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Próxima fecha de corte *" hint="De aquí sale el día de corte de cada mes. Si es 31, en los meses más cortos se usa el último día.">
          <Input type="date" value={corte} onChange={(e) => setCorte(e.target.value)} />
        </Field>
        <Field label="Nota (opcional)">
          <Input value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={300} placeholder="Ej. Paga por transferencia" />
        </Field>
      </div>
    </Dialog>
  );
}

function PagoDialog({ plan, hoy, onClose, personId }: { plan: BillingPlan; hoy: string; onClose: () => void; personId: string }) {
  const m = useBillingMutations(personId);
  // Con periodos vencidos, lo natural es pagar esos.
  const [periodos, setPeriodos] = useState(Math.max(1, plan.overdueCycles));
  const [valor, setValor] = useState("");
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState("");
  const sugerido = plan.amount * periodos;
  const monto = valor.trim() ? Number(valor.replace(/[^\d.]/g, "")) : sugerido;
  const valido = periodos >= 1 && monto > 0 && fecha <= hoy;

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      brand
      icon={<Receipt className="size-6" aria-hidden />}
      title="Registrar pago"
      description={`${plan.name} · próximo corte ${fechaCorta(plan.nextDue)}`}
      className="max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={m.pay.isPending} disabled={!valido} onClick={() => m.pay.mutate({ planId: plan.id, cycles: periodos, amount: valor.trim() ? monto : undefined, paidAt: fecha, note: nota.trim() || undefined }, { onSuccess: onClose })}>
            Registrar {formatMoney(monto, plan.currency)}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Periodos que cubre" hint={`Cada periodo es ${formatMoney(plan.amount, plan.currency)}.`}>
            <Select value={String(periodos)} onChange={(e) => setPeriodos(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1 periodo" : `${n} periodos`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha del pago">
            <Input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
          </Field>
        </div>
        <Field label="Valor recibido" hint={`Si lo dejas vacío se anota ${formatMoney(sugerido, plan.currency)}.`}>
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={String(sugerido)} />
        </Field>
        <Field label="Nota (opcional)">
          <Input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="Ej. Transferencia Bancolombia" />
        </Field>
      </div>
    </Dialog>
  );
}
