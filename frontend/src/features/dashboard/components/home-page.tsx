"use client";

import Link from "next/link";
import { Bot, CalendarPlus, MessageSquarePlus, Plus, Sparkles, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { PageContainer } from "@/components/layout/page-header";
import { Mascot } from "@/components/brand/brand";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useTasks } from "@/features/tasks";
import { formatMoney } from "@/lib/format";
import { PrimerosPasos } from "@/features/ayuda/components/primeros-pasos";
import { usePrimerosPasos } from "@/features/ayuda/hooks/use-ayuda";
import { cn } from "@/lib/utils";
import { useOverview } from "../hooks/use-analytics";
import { AttentionPanel } from "./attention-panel";
import { FunnelBars, GoalRing, KpiCard, VolumeChart } from "./widgets";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

/** Inicio: cambia según el rol (personalización adaptativa). */
export function HomePage() {
  const account = useActiveAccount();
  const user = useSession((s) => s.user);
  const isAdvisor = account?.role === "ADVISOR";
  const { data: o, isPending } = useOverview("30d", !isAdvisor);
  const { data: today } = useTasks({ bucket: "today", mine: true });
  // U10 · Mientras la cuenta esté incompleta (o no se sepa aún), los primeros pasos van arriba de todo y en celular el saludo se achica para que quepan en la primera vista.
  const pasos = usePrimerosPasos(!isAdvisor);
  const conPasos = !isAdvisor && (pasos.isLoading || pasos.data?.visible === true);
  const currency = account?.currency ?? "COP";
  const firstName = user?.name.split(" ")[0];
  // Recompensa variable: cada día un dato distinto y útil.
  const insight = o?.sources[0] ? `«${o.sources[0].source}» es la fuente que más conversaciones trajo en 30 días (${o.sources[0].conversations}).` : null;

  return (
    <PageContainer className="space-y-6">
      {isAdvisor ? null : <PrimerosPasos />}

      <div data-testid="saludo" data-compacto={conPasos} className={cn("relative overflow-hidden rounded-2xl bg-[#141414] px-6 py-6 text-white md:px-8", conPasos && "max-md:px-4 max-md:py-3")}>
        <div className="pointer-events-none absolute -top-24 -right-10 size-72 rounded-full bg-brand opacity-30 blur-[90px]" />
        <div className="relative flex items-center justify-between gap-6">
          <div>
            <p className="text-sm text-zinc-400">{greeting()},</p>
            <h1 className={cn("font-display text-3xl font-extrabold tracking-tight", conPasos && "max-md:text-xl")}>{firstName} 👋</h1>
            <p className={cn("mt-2 max-w-xl text-sm text-zinc-300", conPasos && "max-md:hidden")}>
              {isAdvisor
                ? `Hoy tienes ${today?.length ?? 0} seguimientos. Empieza por lo vencido y deja programada la siguiente acción en cada chat.`
                : (insight ?? "Aquí tienes cómo va la cuenta y lo que necesita tu atención.")}
            </p>
            <div className={cn("mt-4 flex flex-wrap gap-2", conPasos && "max-md:hidden")}>
              <Button size="sm" variant="primary" asChild>
                <Link href="/bandeja">
                  <MessageSquarePlus /> Ir a la bandeja
                </Link>
              </Button>
              <Button size="sm" className="border-white/10 bg-white/10 text-white hover:bg-white/15" asChild>
                <Link href="/contactos?nuevo=1">
                  <UserPlus /> Nuevo contacto
                </Link>
              </Button>
              <Button size="sm" className="border-white/10 bg-white/10 text-white hover:bg-white/15" asChild>
                <Link href="/pipeline?nueva=1">
                  <Plus /> Nueva oportunidad
                </Link>
              </Button>
              <Button size="sm" className="border-white/10 bg-white/10 text-white hover:bg-white/15" asChild>
                <Link href="/seguimientos">
                  <CalendarPlus /> Programar seguimiento
                </Link>
              </Button>
            </div>
          </div>
          <Mascot pose="trabajando" size={136} className="hidden shadow-2xl ring-1 ring-white/10 md:block" />
        </div>
      </div>

      {isAdvisor ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
          <AttentionPanel title="Mi día" />
          <Card>
            <CardHeader title="Seguimientos de hoy" description="Lo que prometiste hacer hoy" />
            <ul className="p-2">
              {today?.length ? (
                today.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2/60">
                    <span className="text-[12px] font-semibold text-brand tabular">{new Date(t.dueAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="flex-1 truncate text-[13.5px]">{t.title}</span>
                    {t.conversationId ? (
                      <Link href={`/bandeja/${t.conversationId}`} className="text-[12px] font-medium text-brand">
                        Abrir
                      </Link>
                    ) : null}
                  </li>
                ))
              ) : (
                <p className="px-3 py-6 text-center text-sm text-muted">Sin seguimientos para hoy.</p>
              )}
            </ul>
          </Card>
        </div>
      ) : isPending || !o ? (
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard label="Ventas (30 días)" value={formatMoney(o.kpis.wonValue.value, currency, true)} change={o.kpis.wonValue.change} hint="Valor de las oportunidades ganadas en el periodo, comparado con los 30 días anteriores." href="/informes" />
            <KpiCard label="Conversaciones nuevas" value={o.kpis.conversations.value} change={o.kpis.conversations.change} href="/bandeja" />
            <KpiCard
              label="1.ª respuesta"
              value={o.kpis.firstResponseMinutes.value != null ? `${o.kpis.firstResponseMinutes.value} min` : "—"}
              hint="Promedio de minutos entre el primer mensaje del cliente y la primera respuesta humana."
              href="/informes"
            />
            <KpiCard label="Conversión" value={`${o.kpis.conversionRate.value}%`} hint="Ventas ganadas sobre conversaciones nuevas del periodo." href="/pipeline" />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
            <AttentionPanel />
            <Card>
              <CardHeader title="Meta del mes" description="Gradiente de objetivo: cada venta acerca la meta" />
              <div className="px-5 py-5">
                <GoalRing achieved={o.goal.achieved} target={o.goal.target} expected={o.goal.expected} currency={currency} />
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader title="Volumen de mensajes" description="Recibidos y enviados por día" />
              <div className="px-3 pt-3 pb-4">
                <VolumeChart data={o.daily} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Embudo" description={`${o.pipeline.openCount} abiertas · ${formatMoney(o.pipeline.expectedValue, currency, true)} esperado`} />
              <div className="px-5 py-4">
                <FunnelBars data={o.funnel} currency={currency} />
              </div>
            </Card>
          </div>

          <Card className="flex flex-wrap items-center gap-6 px-5 py-4">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
              <Bot className="size-5" />
            </span>
            <div className="min-w-40 flex-1">
              <p className="font-semibold">Redzy</p>
              <p className="text-[13px] text-muted">Últimos 30 días</p>
            </div>
            <div>
              <p className="text-[12px] text-muted">Resueltas sin humano</p>
              <p className="font-display text-lg font-bold">{o.ai?.resolvedWithoutHuman ?? 0}</p>
            </div>
            <div>
              <p className="text-[12px] text-muted">Pasadas a asesor</p>
              <p className="font-display text-lg font-bold">{o.ai?.handedOff ?? 0}</p>
            </div>
            <div>
              <p className="text-[12px] text-muted">IA incluida usada</p>
              <p className="font-display text-lg font-bold">{o.ai?.usage.percentOfPlan != null ? `${o.ai.usage.percentOfPlan} %` : "Llave propia"}</p>
            </div>
            <Button size="sm" variant="ghost" asChild>
              <Link href="/agente-ia">
                <Sparkles /> Ajustar a Redzy
              </Link>
            </Button>
          </Card>
        </>
      )}
    </PageContainer>
  );
}
