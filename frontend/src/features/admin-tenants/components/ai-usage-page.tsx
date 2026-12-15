"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Input, Select, Skeleton } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { formatNumber, formatUsd } from "@/lib/format";
import { useAdminAccounts, useAdminMutations, useModelPrices, usePlatformUsage } from "../hooks/use-admin";

const TASK_LABEL: Record<string, string> = { REPLY: "Responder", SUGGEST: "Sugerir", SUMMARIZE: "Resumir", TAG: "Etiquetar", QUALIFY: "Calificar", LAB: "Laboratorio" };

/** Gasto de IA por empresa, modelo y conversación, con la tabla de precios vigente. */
export function AiUsagePage() {
  const [accountId, setAccountId] = useState("");
  const { data: accounts } = useAdminAccounts();
  const { data: u } = usePlatformUsage({ accountId: accountId || undefined });
  const { data: prices } = useModelPrices();
  const { setPrice } = useAdminMutations();
  const [price, setPriceForm] = useState({ provider: "anthropic", model: "", input: "", output: "", cached: "" });

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Consumo de IA"
        description="Cada llamada registra cuenta, conversación, tarea, modelo, tokens y el precio vigente. Base para cobrar a cada empresa lo que consumió."
        actions={
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="h-11 w-full text-base sm:h-10 sm:w-60 sm:text-sm">
            <option value="">Todas las empresas</option>
            {accounts?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        }
      />
      {!u ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            {[
              ["Gasto del mes", formatUsd(u.totals.costUsd, 4)],
              ["Llamadas", formatNumber(u.totals.calls)],
              ["Tokens de entrada", formatNumber(u.totals.inputTokens)],
              ["Tokens de salida", formatNumber(u.totals.outputTokens)],
              ["Usos del respaldo", `${u.totals.fallbackCalls} · ${u.totals.failedCalls} fallos`],
            ].map(([l, v]) => (
              <Card key={l} className="p-4">
                <p className="text-[12px] text-muted">{l}</p>
                <p className="mt-1 font-display text-xl font-bold tabular">{v}</p>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader title="Gasto diario" />
            <div className="h-60 px-3 py-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={u.daily} margin={{ left: -6, right: 8 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted)" tickFormatter={(d) => format(new Date(`${d}T12:00`), "d MMM", { locale: es })} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted)" tickFormatter={(v) => `$${Number(v).toFixed(3)}`} />
                  <Tooltip formatter={(v) => formatUsd(Number(v), 5)} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }} />
                  <Bar dataKey="costUsd" name="USD" fill="var(--brand)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Por empresa" />
              <ul className="p-2">
                {u.byAccount.map((a) => (
                  <li key={a.accountId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm hover:bg-surface-2/50">
                    <span className="font-medium">{a.name}</span>
                    <span className="tabular">
                      <b>{formatUsd(a.costUsd)}</b> <span className="text-muted">· {a.calls} llamadas</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Por modelo" />
              <ul className="p-2">
                {u.byModel.map((m) => (
                  <li key={`${m.provider}/${m.model}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm hover:bg-surface-2/50">
                    <span>
                      <span className="font-mono text-[13px]">{m.model}</span> <Badge>{m.provider}</Badge>
                    </span>
                    <span className="tabular">
                      <b>{formatUsd(m.costUsd)}</b> <span className="text-muted">· {formatNumber(m.inputTokens + m.outputTokens)} tokens</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-1.5 border-t border-border px-5 py-3">
                {u.byTask.map((t) => (
                  <Badge key={t.task}>
                    {TASK_LABEL[t.task] ?? t.task}: {formatUsd(t.costUsd)}
                  </Badge>
                ))}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader title="Conversaciones que más consumen" description="Costo de IA por conversación" />
            <ul className="divide-y divide-border/70 md:hidden" aria-label="Conversaciones que más consumen">
              {u.byConversation.map((c) => (
                <li key={c.conversationId} className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-medium break-words">{c.personName}</p>
                    <p className="shrink-0 font-semibold tabular">{formatUsd(c.costUsd, 5)}</p>
                  </div>
                  <p className="text-[13px] break-words text-muted">{accounts?.find((a) => a.id === c.accountId)?.name}</p>
                  <p className="text-[13px] text-muted tabular">
                    {c.calls} llamadas · {formatNumber(c.tokens)} tokens
                  </p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto p-2 md:block">
              <table className="w-full text-sm">
                <thead className="text-left text-[12px] text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Contacto</th>
                    <th className="px-3 py-2 font-medium">Empresa</th>
                    <th className="px-3 py-2 text-right font-medium">Llamadas</th>
                    <th className="px-3 py-2 text-right font-medium">Tokens</th>
                    <th className="px-3 py-2 text-right font-medium">Costo</th>
                  </tr>
                </thead>
                <tbody>
                  {u.byConversation.map((c) => (
                    <tr key={c.conversationId} className="border-t border-border/70">
                      <td className="px-3 py-2.5 font-medium">{c.personName}</td>
                      <td className="px-3 py-2.5 text-muted">{accounts?.find((a) => a.id === c.accountId)?.name}</td>
                      <td className="px-3 py-2.5 text-right tabular">{c.calls}</td>
                      <td className="px-3 py-2.5 text-right tabular">{formatNumber(c.tokens)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular">{formatUsd(c.costUsd, 5)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Card>
        <CardHeader title="Precios por modelo" description="USD por millón de tokens, con fecha de vigencia (los precios cambian)" />
        <div className="grid grid-cols-1 gap-2 p-5 pb-2 sm:flex sm:flex-wrap">
          <Select value={price.provider} onChange={(e) => setPriceForm({ ...price, provider: e.target.value })} className="h-11 text-base sm:h-10 sm:w-40 sm:text-sm">
            {["anthropic", "openai", "gemini", "openrouter", "mock"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
          <Input value={price.model} onChange={(e) => setPriceForm({ ...price, model: e.target.value })} placeholder="modelo" aria-label="Modelo" className="h-11 text-base sm:h-10 sm:w-48 sm:text-sm" />
          <Input value={price.input} onChange={(e) => setPriceForm({ ...price, input: e.target.value })} placeholder="entrada" aria-label="Precio de entrada" inputMode="decimal" className="h-11 text-base sm:h-10 sm:w-28 sm:text-sm" />
          <Input value={price.output} onChange={(e) => setPriceForm({ ...price, output: e.target.value })} placeholder="salida" aria-label="Precio de salida" inputMode="decimal" className="h-11 text-base sm:h-10 sm:w-28 sm:text-sm" />
          <Input value={price.cached} onChange={(e) => setPriceForm({ ...price, cached: e.target.value })} placeholder="caché" aria-label="Precio de caché" inputMode="decimal" className="h-11 text-base sm:h-10 sm:w-28 sm:text-sm" />
          <Button
            className="h-11 sm:h-10"
            disabled={!price.model || !price.input || !price.output}
            loading={setPrice.isPending}
            onClick={() => setPrice.mutate({ provider: price.provider, model: price.model, inputPerMTok: Number(price.input), outputPerMTok: Number(price.output), cachedPerMTok: price.cached ? Number(price.cached) : 0 })}
          >
            <Plus /> Registrar precio
          </Button>
        </div>
        <ul className="divide-y divide-border/70 md:hidden" aria-label="Precios por modelo">
          {prices?.map((p) => (
            <li key={p.id} className="space-y-1 px-4 py-3 text-sm">
              <p className="break-words">
                <span className="font-mono text-[13px]">{p.model}</span> <Badge>{p.provider}</Badge>
              </p>
              <p className="text-[13px] text-muted tabular">
                Entrada ${Number(p.inputPerMTok)} · Salida ${Number(p.outputPerMTok)} · Caché ${Number(p.cachedPerMTok)}
              </p>
              <p className="text-[13px] text-muted">Vigente desde {format(new Date(p.effectiveFrom), "d MMM yyyy", { locale: es })}</p>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto p-2 md:block">
          <table className="w-full text-sm">
            <thead className="text-left text-[12px] text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Modelo</th>
                <th className="px-3 py-2 text-right font-medium">Entrada</th>
                <th className="px-3 py-2 text-right font-medium">Salida</th>
                <th className="px-3 py-2 text-right font-medium">Caché</th>
                <th className="px-3 py-2 font-medium">Vigente desde</th>
              </tr>
            </thead>
            <tbody>
              {prices?.map((p) => (
                <tr key={p.id} className="border-t border-border/70">
                  <td className="px-3 py-2">
                    <span className="font-mono text-[13px]">{p.model}</span> <Badge>{p.provider}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular">${Number(p.inputPerMTok)}</td>
                  <td className="px-3 py-2 text-right tabular">${Number(p.outputPerMTok)}</td>
                  <td className="px-3 py-2 text-right tabular">${Number(p.cachedPerMTok)}</td>
                  <td className="px-3 py-2 text-muted">{format(new Date(p.effectiveFrom), "d MMM yyyy", { locale: es })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </PageContainer>
  );
}
