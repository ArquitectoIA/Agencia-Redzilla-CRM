"use client";

import { CreditCard, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/primitives";
import { PERIODOS } from "@/features/shell/planes";
import { formatNumber, timeAgo } from "@/lib/format";
import type { AdminAccount } from "../api/admin.service";
import type { TipoDeAccion } from "./accion-de-cuenta";
import { EstadoDeLaCuenta, textoDeDias, textoDeRenovacion } from "./estado-de-cuenta";

/**
 * Una empresa en el celular: en lugar de la fila de la tabla (11 columnas que obligaban a desplazar de lado), una tarjeta
 * con lo mismo — plan, periodo, fecha de renovación, estado con los días que le quedan, y sus tres botones (extender la prueba,
 * activar, suspender), más «Pagos» y «Entrar». Todo botón mide 44 px. Ninguna acción es un interruptor (un roce la haría): cada
 * una abre su ventana y pide el motivo (A6).
 */
export function TarjetaDeEmpresa({
  cuenta: a,
  valor,
  onPlan,
  onPeriodo,
  onVence,
  onEntrar,
  onAccion,
  onPagos,
}: {
  cuenta: AdminAccount;
  /** Lo que paga por cada renovación, con el precio del catálogo de planes. */
  valor: string;
  onPlan: (plan: string) => void;
  onPeriodo: (periodo: string) => void;
  onVence: (vence: string | null) => void;
  onEntrar: () => void;
  onAccion: (tipo: TipoDeAccion) => void;
  onPagos: () => void;
}) {
  const renovacion = textoDeRenovacion(a);
  const puedeExtender = a.plan.trim().toLowerCase() === "demo" && a.estado !== "SUSPENDIDA";
  return (
    <li data-testid="tarjeta-empresa" className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-base font-bold break-words">{a.name}</p>
          <p className="text-[13px] break-words text-muted">
            {a.agency.name} · {a.niche ?? a.slug} · creada {timeAgo(a.createdAt)}
          </p>
        </div>
        <EstadoDeLaCuenta cuenta={a} />
      </div>

      <p className="text-[13px] font-semibold break-words" data-testid="dias-de-cuenta">
        {textoDeDias(a)}
        {renovacion ? <span className="block font-normal text-muted">{renovacion}</span> : null}
      </p>

      <dl className="grid grid-cols-3 gap-2 text-center text-[13px]">
        {[
          ["Usuarios", a.counts.memberships],
          ["Canales", a.counts.channels],
          ["Contactos", formatNumber(a.counts.persons)],
        ].map(([etiqueta, valor]) => (
          <div key={etiqueta} className="rounded-lg bg-surface-2 px-2 py-1.5">
            <dt className="text-muted">{etiqueta}</dt>
            <dd className="font-semibold tabular">{valor}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="font-semibold tabular">{valor}</span>
        {a.whatsappModes.map((m) => (
          <span key={m} className={m === "API" ? "rounded-full bg-emerald-500/12 px-2 py-0.5 text-[12px] font-semibold text-emerald-700" : "rounded-full bg-violet-500/12 px-2 py-0.5 text-[12px] font-semibold text-violet-700"}>
            {m === "API" ? "API" : "Coexistente"}
          </span>
        ))}
        {a.whatsappModes.length === 0 ? <span className="text-muted">Sin WhatsApp</span> : null}
      </div>

      <div className="grid gap-2">
        <label className="grid gap-1 text-[13px] text-muted">
          Plan
          <Select
            value={a.plan}
            aria-label={`Plan de ${a.name}`}
            className="h-11 text-base text-foreground"
            onChange={(e) => {
              const plan = e.currentTarget.value;
              if (plan !== a.plan) onPlan(plan);
            }}
          >
            {["Demo", "Básico", "Profesional"].includes(a.plan) ? null : <option value={a.plan}>{a.plan}</option>}
            <option value="Demo">Demo</option>
            <option value="Básico">Básico</option>
            <option value="Profesional">Profesional</option>
          </Select>
        </label>
        <label className="grid gap-1 text-[13px] text-muted">
          Periodo de renovación
          <Select value={a.planPeriodo} aria-label={`Periodo de renovación de ${a.name}`} className="h-11 text-base text-foreground" onChange={(e) => onPeriodo(e.currentTarget.value)}>
            {PERIODOS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="grid gap-1 text-[13px] text-muted">
          Fecha de renovación
          <Input
            key={a.planVenceEl ?? "sin-fecha"}
            type="date"
            defaultValue={a.planVenceEl?.slice(0, 10) ?? ""}
            aria-label={`Fecha de renovación del plan de ${a.name}`}
            className="h-11 text-base text-foreground"
            onChange={(e) => {
              const vence = e.currentTarget.value || null;
              if (vence !== (a.planVenceEl?.slice(0, 10) ?? null)) onVence(vence);
            }}
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Button className="h-11 px-2 text-[13px]" disabled={!puedeExtender} onClick={() => onAccion("extender")} aria-label={`Extender prueba de ${a.name}`}>
          Extender
        </Button>
        <Button variant="primary" className="h-11 px-2 text-[13px]" onClick={() => onAccion("activar")} aria-label={`Activar ${a.name}`}>
          Activar
        </Button>
        <Button variant="danger" className="h-11 px-2 text-[13px]" disabled={a.estado === "SUSPENDIDA"} onClick={() => onAccion("suspender")} aria-label={`Suspender ${a.name}`}>
          Suspender
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button className="h-11" onClick={onPagos} aria-label={`Ver pagos de ${a.name}`}>
          <CreditCard /> Pagos
        </Button>
        <Button className="h-11" onClick={onEntrar}>
          <LogIn /> Entrar
        </Button>
      </div>
    </li>
  );
}
