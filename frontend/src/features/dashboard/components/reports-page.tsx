"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader, Segmented, Skeleton } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { PRESENCE_COLOR } from "@/features/team";
import { formatMoney, formatUsd } from "@/lib/format";
import { useOverview, useTeamStats } from "../hooks/use-analytics";
import { FunnelBars, KpiCard, VolumeChart } from "./widgets";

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

/** Informes: qué fuente vende, dónde se pierde la venta y cómo trabajan el equipo y el agente. */
export function ReportsPage() {
  const account = useActiveAccount();
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const { data: o } = useOverview(Number(days));
  const { data: team } = useTeamStats(Number(days));
  const currency = account?.currency ?? "COP";

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Informes"
        description="Cada cifra se compara con el periodo anterior. Ventas reales, no las conversiones que reporta cada red."
        actions={
          <Segmented
            value={days}
            onChange={setDays}
            options={[
              { value: "7", label: "7 días" },
              { value: "30", label: "30 días" },
              { value: "90", label: "90 días" },
            ]}
          />
        }
      />
      {!o ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <KpiCard label="Ventas" value={formatMoney(o.kpis.wonValue.value, currency, true)} change={o.kpis.wonValue.change} />
            <KpiCard label="Ventas ganadas" value={o.kpis.wonValue.count} />
            <KpiCard label="Contactos nuevos" value={o.kpis.newContacts.value} change={o.kpis.newContacts.change} />
            <KpiCard label="Conversaciones" value={o.kpis.conversations.value} change={o.kpis.conversations.change} />
            <KpiCard label="1.ª respuesta" value={o.kpis.firstResponseMinutes.value != null ? `${o.kpis.firstResponseMinutes.value} min` : "—"} hint="Solo cuenta la primera respuesta humana." />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="¿Dónde se pierde la venta?" description="Oportunidades y valor por etapa" />
              <div className="px-5 py-4">
                <FunnelBars data={o.funnel} currency={currency} />
              </div>
            </Card>
            <Card>
              <CardHeader title="¿Qué fuente trae conversaciones?" description="Anuncio de origen o tráfico directo" />
              <div className="h-64 px-3 py-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={o.sources} layout="vertical" margin={{ left: 20, right: 16 }}>
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis type="category" dataKey="source" width={170} tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted)" />
                    <Tooltip cursor={{ fill: "var(--surface-2)" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }} />
                    <Bar dataKey="conversations" name="Conversaciones" fill="var(--brand)" radius={[0, 6, 6, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="¿Quién atiende bien?"
              description="Tiempos de respuesta, ventas y puntaje de atención por asesor"
              action={
                <Button size="sm" variant="ghost" onClick={() => team && download(`equipo-${days}d.csv`, toCsv(team as unknown as Record<string, unknown>[]))}>
                  <Download /> CSV
                </Button>
              }
            />
            <div className="overflow-x-auto p-2">
              <table className="w-full text-sm">
                <thead className="text-left text-[12px] text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Asesor</th>
                    <th className="px-3 py-2 text-right font-medium">Conversaciones</th>
                    <th className="px-3 py-2 text-right font-medium">1.ª respuesta</th>
                    <th className="px-3 py-2 text-right font-medium">Ventas</th>
                    <th className="px-3 py-2 text-right font-medium">Valor vendido</th>
                    <th className="px-3 py-2 text-right font-medium">Reasignaciones</th>
                    <th className="px-3 py-2 text-right font-medium">Puntaje de atención</th>
                  </tr>
                </thead>
                <tbody>
                  {team?.map((r) => (
                    <tr key={r.userId} className="border-t border-border/70">
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-2.5">
                          <span className="relative">
                            <Avatar name={r.name} size={30} />
                            <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface" style={{ background: PRESENCE_COLOR[r.presence] }} />
                          </span>
                          <span className="font-medium">{r.name}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular">{r.conversations}</td>
                      <td className="px-3 py-2.5 text-right tabular">{r.firstResponseMinutes != null ? `${r.firstResponseMinutes} min` : "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular">{r.wonCount}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular">{formatMoney(r.wonValue, currency)}</td>
                      <td className="px-3 py-2.5 text-right tabular">{r.slaBreaches ? <Badge tone="danger">{r.slaBreaches}</Badge> : 0}</td>
                      <td className="px-3 py-2.5 text-right">
                        <span className="inline-flex items-center gap-2">
                          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2">
                            <span className="block h-full rounded-full" style={{ width: `${r.attentionScore}%`, background: r.attentionScore >= 60 ? "var(--success)" : "var(--danger)" }} />
                          </span>
                          <b className="tabular">{r.attentionScore}</b>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <Card>
              <CardHeader title="Volumen diario" />
              <div className="px-3 py-4">
                <VolumeChart data={o.daily} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Agente de IA" description="¿Cuánto trabajo hace y qué tan bien?" />
              <dl className="grid grid-cols-2 gap-4 px-5 py-5 text-sm">
                <div>
                  <dt className="text-[12px] text-muted">Resueltas sin humano</dt>
                  <dd className="font-display text-xl font-bold">{o.ai.resolvedWithoutHuman}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-muted">Pasadas a asesor</dt>
                  <dd className="font-display text-xl font-bold">{o.ai.handedOff}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-muted">Costo de IA</dt>
                  <dd className="font-display text-xl font-bold">{formatUsd(o.ai.costUsd, 2)}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-muted">Costo por conversación</dt>
                  <dd className="font-display text-xl font-bold">{formatUsd(o.ai.costPerConversation, 4)}</dd>
                </div>
              </dl>
            </Card>
          </div>
        </>
      )}
    </PageContainer>
  );
}
