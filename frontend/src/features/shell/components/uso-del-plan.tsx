"use client";

import { LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso, Card, Skeleton } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import type { ClaveDeLimite, NivelDeUso, UsoDeLimite } from "../api/billing.service";
import { useUsoDelPlan } from "../hooks/use-cobro";
import { useNumeroSoporte } from "../hooks/use-numero-soporte";
import { enlaceDeAyuda } from "../soporte";

const NOMBRE: Record<ClaveDeLimite, { titulo: string; frase: string; unidad: string }> = {
  channels: { titulo: "Números de WhatsApp", frase: "números de WhatsApp", unidad: "números" },
  users: { titulo: "Personas del equipo", frase: "personas del equipo", unidad: "personas" },
  contacts: { titulo: "Contactos activos", frase: "contactos activos", unidad: "contactos" },
};
const RELLENO: Record<NivelDeUso, string> = { ok: "bg-success", warning: "bg-warning", full: "bg-danger" };
const ESTADO: Record<NivelDeUso, string | null> = { ok: null, warning: "Casi lleno", full: "Tope alcanzado" };
const n = (v: number) => v.toLocaleString("es-CO");

/** Qué significa cada límite, en una frase que se entiende sin saber de planes. */
const AYUDA: Record<ClaveDeLimite, string> = {
  channels: "Los canales de prueba no cuentan.",
  users: "Cuentan las personas activas y las invitaciones pendientes.",
  contacts: "Contactos que escribieron o a los que se escribió en los últimos 90 días.",
};

function Barra({ uso }: { uso: UsoDeLimite }) {
  const { titulo, unidad } = NOMBRE[uso.key];
  const estado = ESTADO[uso.level];
  return (
    <li className="space-y-1.5" data-testid={`uso-${uso.key}`} data-nivel={uso.level}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="min-w-0 text-sm font-semibold">{titulo}</p>
        <p className="text-sm tabular-nums">
          <span className="font-semibold">{n(uso.used)}</span> de {n(uso.max)}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label={`${titulo}: ${n(uso.used)} de ${n(uso.max)} ${unidad}`}
        aria-valuemin={0}
        aria-valuemax={uso.max}
        aria-valuenow={Math.min(uso.used, uso.max)}
        className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2"
      >
        <div className={`h-full rounded-full transition-[width] duration-300 ${RELLENO[uso.level]}`} style={{ width: `${Math.max(uso.used > 0 ? 2 : 0, uso.percent)}%` }} />
      </div>
      <p className="break-words text-[13px] text-muted">
        {estado ? <span className="font-semibold text-foreground">{estado}. </span> : null}
        {AYUDA[uso.key]}
      </p>
    </li>
  );
}

/** A5 · «Uso de tu plan» en Suscripción: una barra por límite, apiladas, con aviso desde el 80 % y qué hacer al llegar al tope. */
export function UsoDelPlan() {
  const { data, isLoading, isError } = useUsoDelPlan();
  const cuenta = useActiveAccount();
  const numeroSoporte = useNumeroSoporte();
  if (isError) return null;
  const llenos = data?.limits.filter((l) => l.level === "full") ?? [];
  const casi = data?.limits.filter((l) => l.level === "warning") ?? [];
  return (
    <section className="max-w-xl space-y-3" aria-labelledby="titulo-uso-del-plan" data-testid="uso-del-plan">
      <h2 id="titulo-uso-del-plan" className="text-sm font-semibold">Uso de tu plan</h2>
      <Card className="space-y-5 p-4 sm:p-6">
        {isLoading || !data ? (
          <div className="space-y-4" aria-busy="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            {llenos.length ? (
              <div data-testid="aviso-tope"><Aviso tone="danger">
                Llegaste al tope de {llenos.map((l) => NOMBRE[l.key].frase).join(" y ")} de tu plan {data.plan}. No se pierde nada de lo que ya tienes; para agregar más, escribe a asistencia y ampliamos tu plan.
              </Aviso></div>
            ) : casi.length ? (
              <div data-testid="aviso-80"><Aviso tone="warning" className="text-foreground">
                Ya usas el 80 % o más de {casi.map((l) => NOMBRE[l.key].frase).join(" y ")}. Si necesitas más, escribe a asistencia y ampliamos tu plan.
              </Aviso></div>
            ) : null}
            <ul className="space-y-5">{data.limits.map((l) => <Barra key={l.key} uso={l} />)}</ul>
            {llenos.length || casi.length ? (
              <Button asChild size="lg" className="min-h-11 w-full sm:w-auto">
                <a href={enlaceDeAyuda(cuenta?.name, numeroSoporte)} target="_blank" rel="noopener noreferrer">
                  <LifeBuoy /> Escribir a asistencia
                </a>
              </Button>
            ) : null}
          </>
        )}
      </Card>
    </section>
  );
}
