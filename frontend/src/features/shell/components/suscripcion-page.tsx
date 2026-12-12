"use client";

import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso, Card } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useEstadoDelPlan } from "../hooks/use-estado-del-plan";
import { PRECIO_MENSUAL_COP, periodoDe, pesos, planDePago } from "../planes";
import { enlaceDeSoporte } from "../soporte";
import { insigniaDePlan } from "./perfil-menu";
import { ESTILO_DEL_PLAN, PALABRA_DEL_PLAN } from "./plan-estado";

const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const enDias = (n: number) => (n <= 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`);

/** Suscripción de la cuenta: plan, precio en COP, estado y fecha de renovación. Con la cuenta suspendida es la única pantalla a la que se puede entrar. */
export function SuscripcionPage() {
  const cuenta = useActiveAccount();
  const { estado, dias, venceEl, bloqueada } = useEstadoDelPlan();
  const insignia = insigniaDePlan(cuenta?.plan);
  const periodo = periodoDe(cuenta?.planPeriodo);
  const clase = planDePago(cuenta?.plan);
  const mensual = clase ? PRECIO_MENSUAL_COP[clase] : null;
  const aviso =
    estado === "suspendido"
      ? cuenta?.plan && cuenta.plan.toLowerCase() === "demo"
        ? "Tu demo gratuita terminó. Elige un plan y realiza el pago para entrar a la bandeja y seguir usando el CRM."
        : "Tu cuenta está suspendida por falta de pago. Realiza el pago para volver a entrar a la bandeja y seguir usando el CRM."
      : estado === "demo"
        ? `Estás en la demo gratuita${dias !== null ? `: termina ${enDias(dias)}` : ""}. Elige un plan antes de que termine.`
        : estado === "vence"
          ? dias !== null && dias >= 0
            ? `Tu plan se renueva ${enDias(dias)}. Paga a tiempo para que no se suspenda.`
            : "Tu fecha de renovación ya pasó. Paga cuanto antes para que la cuenta no se suspenda."
          : null;
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Suscripción" description={cuenta?.name} />
      {aviso ? <Aviso tone={estado === "activo" ? "info" : estado === "vence" ? "warning" : "danger"}>{aviso}</Aviso> : null}
      <Card className="max-w-xl space-y-5 p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[12px] text-muted">Plan</p>
            <p className="flex items-center gap-2 text-xl font-semibold">
              {cuenta?.plan}
              {insignia ? <span className="rounded-md border-2 border-brand/50 px-1.5 py-0.5 text-[11px] font-bold text-brand">{insignia}</span> : null}
            </p>
          </div>
          <span className={`rounded-md border px-2 py-0.5 text-[13px] font-semibold ${ESTILO_DEL_PLAN[estado]}`}>{PALABRA_DEL_PLAN[estado]}</span>
        </div>
        {clase ? (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-[12px] text-muted">Precio mensual (COP)</p>
              <p className="font-medium">{mensual !== null ? pesos(mensual) : "Precio por definir"}</p>
            </div>
            <div>
              <p className="text-[12px] text-muted">Renovación {periodo.label.toLowerCase()}</p>
              <p className="font-medium">{mensual !== null ? pesos(mensual * periodo.meses) : "Por definir"}</p>
            </div>
          </div>
        ) : null}
        <div>
          <p className="text-[12px] text-muted">{estado === "demo" || estado === "suspendido" && !clase ? "La demo termina" : "Fecha de renovación"}</p>
          <p className="font-medium">{venceEl ? fechaLarga(venceEl) : "Sin fecha: tu plan está al día"}</p>
        </div>
        <Button asChild>
          <a href={enlaceDeSoporte(`Hola, quiero pagar la suscripción de ${cuenta?.name ?? "mi cuenta"} (plan ${cuenta?.plan ?? ""}).`)} target="_blank" rel="noopener noreferrer">
            <CreditCard /> Pagar
          </a>
        </Button>
        <p className="text-[12px] text-muted">Por ahora el pago se coordina por WhatsApp con soporte{bloqueada ? "; al confirmarlo, se levanta la suspensión" : ""}. La pasarela de pago llegará más adelante.</p>
      </Card>
    </PageContainer>
  );
}
