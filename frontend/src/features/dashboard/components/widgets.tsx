"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Info } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Card, Tip } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Indicador con periodo anterior y variación; la definición aparece al pasar el cursor. */
export function KpiCard({ label, value, change, hint, href, invert }: { label: string; value: ReactNode; change?: number | null; hint?: string; href?: string; invert?: boolean }) {
  const good = change == null ? null : invert ? change < 0 : change >= 0;
  const body = (
    <Card className={cn("h-full p-4 transition", href && "hover:border-brand/30 hover:shadow-pop")}>
      <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-muted">
        {label}
        {hint ? (
          <Tip content={hint}>
            <Info className="size-3.5 cursor-help opacity-70" />
          </Tip>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
        <span className="font-display text-[26px] leading-none font-bold tracking-tight tabular">{value}</span>
        {change != null ? (
          <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[12px] font-semibold tabular", good ? "bg-success/10 text-success" : "bg-danger/10 text-danger")}>
            {change >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(change)}%
          </span>
        ) : null}
      </div>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/** Anillo de avance (cierre): se lee completo aunque falte una parte. */
export function GoalRing({ achieved, target, expected, currency }: { achieved: number; target: number | null; expected: number; currency: string }) {
  const pct = target ? Math.min(100, Math.round((achieved / target) * 100)) : 0;
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 120 120" className="size-32 shrink-0 -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="12" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--brand)" strokeWidth="12" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100} className="transition-[stroke-dashoffset] duration-700" />
        <text x="60" y="66" textAnchor="middle" className="rotate-90 fill-foreground font-display text-[22px] font-bold" style={{ transformOrigin: "60px 60px" }}>
          {target ? `${pct}%` : "—"}
        </text>
      </svg>
      <div className="space-y-2 text-sm">
        <div>
          <p className="text-[12px] text-muted">Vendido este mes</p>
          <p className="font-display text-xl font-bold tabular">{formatMoney(achieved, currency)}</p>
        </div>
        <div className="flex gap-6">
          <div>
            <p className="text-[12px] text-muted">Meta</p>
            <p className="font-semibold tabular">{target ? formatMoney(target, currency, true) : "Sin meta"}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted">Valor esperado</p>
            <p className="font-semibold tabular">{formatMoney(expected, currency, true)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function VolumeChart({ data }: { data: { day: string; inbound: number; outbound: number }[] }) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: -16, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted)" tickFormatter={(d) => format(new Date(`${d}T12:00`), "d MMM", { locale: es })} />
          <YAxis tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted)" allowDecimals={false} />
          <Tooltip
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }}
            labelFormatter={(d) => format(new Date(`${d}T12:00`), "EEEE d MMM", { locale: es })}
          />
          <Area type="monotone" dataKey="inbound" name="Recibidos" stroke="var(--brand)" strokeWidth={2} fill="url(#gIn)" />
          <Area type="monotone" dataKey="outbound" name="Enviados" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="4 4" fill="transparent" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Embudo de izquierda a derecha (continuidad y mapeo natural). */
export function FunnelBars({ data, currency }: { data: { stageId: string; name: string; kind: string; color: string | null; count: number; value: number }[]; currency: string }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="space-y-2.5">
      {data.map((d) => (
        <Link key={d.stageId} href="/pipeline" className="group block max-md:py-1.5">
          <div className="mb-1 flex items-baseline justify-between text-[13px]">
            <span className="font-medium">{d.name}</span>
            <span className="text-muted tabular">
              {d.count} · {formatMoney(d.value, currency, true)}
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full transition-all group-hover:brightness-110" style={{ width: `${(d.count / max) * 100}%`, background: d.color ?? "var(--brand)" }} />
          </div>
        </Link>
      ))}
    </div>
  );
}
