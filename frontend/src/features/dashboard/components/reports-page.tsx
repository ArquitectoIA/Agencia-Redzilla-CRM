"use client";

import { useState } from "react";
import { Bot, ChevronDown, Download, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { PRESENCE_COLOR } from "@/features/team";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { InformePeriodo, Overview, TeamRow } from "../api/analytics.service";
import { useOverview, useTeamStats } from "../hooks/use-analytics";
import { FunnelBars, KpiCard, VolumeChart } from "./widgets";

const PERIODOS: { value: InformePeriodo; label: string; corto: string }[] = [
  { value: "today", label: "Hoy", corto: "hoy" },
  { value: "7d", label: "7 días", corto: "los últimos 7 días" },
  { value: "30d", label: "30 días", corto: "los últimos 30 días" },
];

function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return [headers.join(","), ...rows.map((r) => headers.map((h) => JSON.stringify(r[h] ?? "")).join(","))].join("\n");
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Selector de periodo con botones de 44 px de alto; ocupa todo el ancho en celular. */
function SelectorDePeriodo({ value, onChange }: { value: InformePeriodo; onChange: (v: InformePeriodo) => void }) {
  return (
    <div role="group" aria-label="Periodo" className="grid w-full grid-cols-3 gap-1 rounded-xl border border-border-input bg-surface-2 p-1 sm:inline-grid sm:w-auto">
      {PERIODOS.map((p) => (
        <button
          key={p.value}
          type="button"
          aria-pressed={value === p.value}
          onClick={() => onChange(p.value)}
          className={cn(
            "min-h-11 rounded-lg px-4 text-sm font-medium text-muted transition active:scale-[0.98]",
            value === p.value && "bg-surface font-semibold text-foreground shadow-card",
          )}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

/** Un asesor en una tarjeta: nada de tablas anchas, se lee igual en celular y en computador. */
function TarjetaDeAsesor({ r, currency }: { r: TeamRow; currency: string }) {
  const bien = r.attentionScore >= 60;
  return (
    <li className="rounded-xl border border-border/70 p-3.5" data-testid="tarjeta-asesor">
      <div className="flex items-center gap-2.5">
        <span className="relative shrink-0">
          <Avatar name={r.name} size={36} />
          <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface" style={{ background: PRESENCE_COLOR[r.presence] }} />
        </span>
        <span className="min-w-0 flex-1 font-medium break-words">{r.name}</span>
        <span className="inline-flex shrink-0 items-center gap-2" aria-label={`Puntaje de atención ${r.attentionScore}`}>
          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full rounded-full" style={{ width: `${r.attentionScore}%`, background: bien ? "var(--success)" : "var(--danger)" }} />
          </span>
          <b className="tabular text-sm">{r.attentionScore}</b>
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
        <Dato label="Conversaciones" value={r.conversations} />
        <Dato label="Tiempo de respuesta" value={r.firstResponseMinutes != null ? `${r.firstResponseMinutes} min` : "—"} />
        <Dato label="Ventas" value={r.wonCount} />
        <Dato label="Valor vendido" value={formatMoney(r.wonValue, currency, true)} fuerte />
        <Dato label="Reasignaciones" value={r.slaBreaches ? <Badge tone="danger">{r.slaBreaches}</Badge> : 0} />
      </dl>
    </li>
  );
}

function Dato({ label, value, fuerte }: { label: string; value: React.ReactNode; fuerte?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={cn("tabular break-words", fuerte && "font-semibold")}>{value}</dd>
    </div>
  );
}

/** Lo que hicieron la IA y Redzy: chats resueltos sin humano, tareas de Redzy y cuánto de la IA incluida se usó (en %, nunca en dólares). */
function BloqueIaYRedzy({ o }: { o: Overview }) {
  const ai = o.ai;
  if (!ai) return null;
  const { percentOfPlan, ownKeys } = ai.usage;
  return (
    <Card data-testid="bloque-ia-redzy">
      <CardHeader title="Lo que hicieron la IA y Redzy" description="Trabajo que no tuvo que hacer una persona" action={<Bot className="size-5 shrink-0 text-brand" aria-hidden />} />
      <dl className="grid grid-cols-1 gap-4 px-5 py-5 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-[12.5px] text-muted">Chats resueltos sin humano</dt>
          <dd className="font-display text-2xl font-bold tabular" data-testid="resueltos-sin-humano">{ai.resolvedWithoutHuman}</dd>
          <p className="mt-0.5 text-[12px] text-muted">Ya resueltos, atendidos solo por la IA.</p>
        </div>
        <div>
          <dt className="text-[12.5px] text-muted">Pasados a un asesor</dt>
          <dd className="font-display text-2xl font-bold tabular">{ai.handedOff}</dd>
        </div>
        <div>
          <dt className="text-[12.5px] text-muted">Tareas hechas por Redzy</dt>
          {o.redzy?.available ? (
            <dd className="font-display text-2xl font-bold tabular" data-testid="tareas-redzy">{o.redzy.tasksDone}</dd>
          ) : (
            <dd className="flex items-center gap-1.5 text-[13px] text-muted" data-testid="tareas-redzy-pronto">
              <Sparkles className="size-4 shrink-0" aria-hidden /> Aquí verás lo que Redzy haga por ti.
            </dd>
          )}
        </div>
      </dl>
      <div className="border-t border-border/70 px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-[13px] font-medium">IA incluida en tu plan</p>
          <p className="text-[13px] text-muted" data-testid="uso-ia">
            {ownKeys ? "Usas tu propia IA: no gasta la de tu plan." : `Usaste el ${percentOfPlan ?? 0} % en ${PERIODOS.find((p) => p.value === o.period.key)?.corto ?? "el periodo"}.`}
          </p>
        </div>
        {ownKeys ? null : (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="IA incluida usada" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentOfPlan ?? 0}>
            <div className="h-full rounded-full transition-all" style={{ width: `${percentOfPlan ?? 0}%`, background: (percentOfPlan ?? 0) >= 90 ? "var(--danger)" : "var(--brand)" }} />
          </div>
        )}
      </div>
    </Card>
  );
}

/** Fuentes de conversación: lista con barras que bajan de línea; sin gráfica de ancho fijo. */
function ListaDeFuentes({ data }: { data: Overview["sources"] }) {
  const max = Math.max(1, ...data.map((d) => d.conversations));
  if (!data.length) return <p className="px-5 py-4 text-sm text-muted">Sin conversaciones en este periodo.</p>;
  return (
    <ul className="space-y-3 px-5 py-4">
      {data.map((d) => (
        <li key={d.source}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 font-medium break-words">{d.source}</span>
            <span className="shrink-0 text-muted tabular">{d.conversations}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-brand" style={{ width: `${(d.conversations / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Informes: un solo tablero con lo básico (chats, ventas, dónde se pierde la venta, quién atiende bien y lo que hacen la IA y Redzy). */
export function ReportsPage() {
  const account = useActiveAccount();
  const [period, setPeriod] = useState<InformePeriodo>("30d");
  const { data: o, isPlaceholderData } = useOverview(period);
  const { data: team } = useTeamStats(period);
  const currency = account?.currency ?? "COP";
  const corto = PERIODOS.find((p) => p.value === period)?.corto ?? "";

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Informes"
        description="Cada cifra se compara con el periodo anterior. Ventas reales, no las conversiones que reporta cada red."
        actions={<SelectorDePeriodo value={period} onChange={setPeriod} />}
        className="[&>div:last-child]:w-full sm:[&>div:last-child]:w-auto"
      />
      {!o ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <div className={cn("space-y-6 transition-opacity", isPlaceholderData && "opacity-60")} aria-busy={isPlaceholderData}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="cifras">
            <KpiCard label="Chats atendidos" value={o.kpis.conversations.value} change={o.kpis.conversations.change} hint="Conversaciones nuevas del periodo." />
            <KpiCard label="Ventas" value={formatMoney(o.kpis.wonValue.value, currency, true)} change={o.kpis.wonValue.change} hint={`${o.kpis.wonValue.count} ventas ganadas en ${corto}.`} />
            <KpiCard label="Tiempo de respuesta" value={o.kpis.firstResponseMinutes.value != null ? `${o.kpis.firstResponseMinutes.value} min` : "—"} hint="Primera respuesta de una persona." />
            {o.ai ? <KpiCard label="Resueltos por la IA" value={o.ai.resolvedWithoutHuman} hint="Chats ya resueltos que atendió solo la IA." /> : <KpiCard label="Contactos nuevos" value={o.kpis.newContacts.value} change={o.kpis.newContacts.change} />}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="¿Dónde se pierde la venta?" description={`Oportunidades que entraron en ${corto}, por la etapa en que están hoy`} />
              <div className="px-5 py-4">
                <FunnelBars data={o.funnel} currency={currency} />
              </div>
            </Card>
            <BloqueIaYRedzy o={o} />
          </div>

          <Card>
            <CardHeader
              title="¿Quién atiende bien?"
              description="Respuesta, ventas y puntaje de atención"
              action={
                team?.length ? (
                  <Button size="sm" variant="ghost" className="min-h-11" onClick={() => download(`equipo-${period}.csv`, toCsv(team as unknown as Record<string, unknown>[]))}>
                    <Download /> CSV
                  </Button>
                ) : null
              }
            />
            <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="equipo">
              {team?.length ? team.map((r) => <TarjetaDeAsesor key={r.userId} r={r} currency={currency} />) : <li className="px-1 py-2 text-sm text-muted">Aún no hay asesores con actividad.</li>}
            </ul>
          </Card>

          <details className="group rounded-2xl border border-border bg-surface shadow-card" data-testid="mas-detalle">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-[15px] font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
              Más detalle: volumen diario y fuentes
              <ChevronDown className="size-4 shrink-0 text-muted transition group-open:rotate-180" aria-hidden />
            </summary>
            <div className="grid gap-6 border-t border-border/70 p-4 lg:grid-cols-[1.5fr_1fr]">
              <div>
                <h3 className="px-1 pb-2 text-[14px] font-semibold">Volumen diario</h3>
                <VolumeChart data={o.daily} />
              </div>
              <div>
                <h3 className="px-1 pb-1 text-[14px] font-semibold">¿Qué fuente trae conversaciones?</h3>
                <ListaDeFuentes data={o.sources} />
              </div>
            </div>
          </details>
        </div>
      )}
    </PageContainer>
  );
}
