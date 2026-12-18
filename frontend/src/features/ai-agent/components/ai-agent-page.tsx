"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMarcarIaRevisada } from "@/features/ayuda/hooks/use-ayuda";
import { useAgentConfig, useAgentMutations, useAiUsage } from "../hooks/use-ai-agent";
import type { AgentConfig, AgentConfigUpdate } from "../api/ai-agent.service";
import { EntrenamientoCard } from "./entrenamiento-card";
import { PanelAprendizaje, PanelAtencion, PanelConsumo, PanelResumen, type ContextoAgente } from "./paneles-agente";
import { PESTANAS, PestanasAgente, pestanaValida, type PestanaId } from "./pestanas-agente";
import { Avanzado } from "./avanzado";
import { ConectaTuIaCard } from "./conecta-tu-ia-card";
import { ProveedoresCard } from "./proveedores-card";

/** Quienes pueden ver la configuración completa del agente; el resto, por ahora, solo ve el entrenamiento. */
const VEN_CONFIGURACION = ["OWNER", "ADMIN", "MANAGER"];
/** Quienes pueden cambiarla, y con ella los proveedores y las llaves. */
const EDITAN = ["OWNER", "ADMIN"];

export function AiAgentPage() {
  const account = useActiveAccount();
  // C2 · Abrir esta pantalla cumple «revisar la IA» y «conocer a Redzy» en los primeros pasos.
  const { pendiente, marcar, enCurso } = useMarcarIaRevisada();
  useEffect(() => {
    if (pendiente && !enCurso) marcar();
  }, [pendiente, enCurso, marcar]);
  if (account && !VEN_CONFIGURACION.includes(account.role)) {
    // Un asesor no ve instrucciones, llaves ni consumo: solo el entrenamiento, que es lo que se abrió a todos.
    return (
      <PageContainer className="space-y-6">
        <PageHeader title="Redzy" description="Entrena a Redzy con tus respuestas: propone, y tú envías, corriges o descartas." />
        <EntrenamientoCard />
      </PageContainer>
    );
  }
  // useSearchParams (la pestaña vive en la dirección) pide un Suspense.
  return (
    <Suspense fallback={<PageContainer><Skeleton className="h-96 rounded-2xl" /></PageContainer>}>
      <AiAgentCompleta />
    </Suspense>
  );
}

function AiAgentCompleta() {
  const account = useActiveAccount();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: cfg, isPending } = useAgentConfig();
  const { data: usage } = useAiUsage();
  const { update, preview } = useAgentMutations();
  const [draft, setDraft] = useState<AgentConfigUpdate>({});
  const [testMessage, setTestMessage] = useState("Hola, ¿cuánto cuesta el plan Pro? Estoy en Bogotá y lo quiero ya");
  const canEdit = !!account && EDITAN.includes(account.role);

  if (isPending || !cfg) {
    return (
      <PageContainer>
        <Skeleton className="h-96 rounded-2xl" />
      </PageContainer>
    );
  }

  // Los proveedores y sus llaves son solo de dueño y administrador: el gerente no ve esa pestaña.
  const visibles = PESTANAS.map((p) => p.id).filter((id) => id !== "proveedores" || canEdit);
  const activa = pestanaValida(params.get("pestana"), visibles);
  const ir = (p: PestanaId) => router.replace(`${pathname}?pestana=${p}`, { scroll: false });

  const v: AgentConfig = { ...cfg, ...draft };
  const set: ContextoAgente["set"] = (k, val) => setDraft((d) => ({ ...d, [k]: val }));
  const ctx: ContextoAgente = { cfg, v, set, canEdit };
  const dirty = Object.keys(draft).length > 0;

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Redzy"
        description="Redzy hace dos trabajos: atiende a tus clientes y trabaja por dentro (resume, etiqueta, califica y aprende)."
        actions={
          canEdit ? (
            <Button variant="primary" onClick={() => update.mutate(draft, { onSuccess: () => setDraft({}) })} disabled={!dirty} loading={update.isPending}>
              Guardar cambios
            </Button>
          ) : null
        }
      />

      <PestanasAgente visibles={visibles} activa={activa} onChange={ir} />

      <div id="panel-agente" role="tabpanel" aria-labelledby={`pestana-${activa}`} className="space-y-6">
        {activa === "resumen" ? <PanelResumen ctx={ctx} ir={ir} /> : null}
        {activa === "atencion" ? <PanelAtencion ctx={ctx} probar={preview} mensaje={testMessage} setMensaje={setTestMessage} /> : null}
        {activa === "aprendizaje" ? <PanelAprendizaje /> : null}
        {activa === "proveedores" ? (
          <div className="space-y-6">
            <ConectaTuIaCard />
            <Avanzado testId="avanzado-proveedores" ayuda="Proveedores y modelos con los que Redzy atiende y trabaja por dentro">
              <ProveedoresCard role="ATENCION" />
              <ProveedoresCard role="INTERNO" />
            </Avanzado>
          </div>
        ) : null}
        {activa === "consumo" ? <PanelConsumo ctx={ctx} usage={usage} /> : null}
      </div>
    </PageContainer>
  );
}
