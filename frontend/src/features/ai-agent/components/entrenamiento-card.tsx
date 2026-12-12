"use client";

import { Card, CardHeader, Skeleton, Switch } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import type { Improvement } from "../api/ai-agent.service";
import { useSetTrainingMode, useTrainingStats } from "../hooks/use-ai-agent";

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Acierto antes y después de la primera lección activa; si a algún lado le faltan respuestas revisadas, lo dice. */
function MejoraConLecciones({ mejora }: { mejora: Improvement }) {
  const { before, after } = mejora;
  return (
    <p data-testid="mejora" className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
      {before && after ? (
        <>
          Antes de las lecciones: <b>{pct(before.accuracy)}</b>. Con lecciones: <b>{pct(after.accuracy)}</b>.
        </>
      ) : (
        <span className="text-muted">
          Mejora con lecciones: todavía no hay datos suficientes{mejora.activatedAt ? ` (hacen falta ${mejora.needed} respuestas revisadas antes y después de la primera lección)` : " (aún no hay lecciones activas)"}.
        </span>
      )}
    </p>
  );
}

/** Quién puede encender el entrenamiento mientras se definen los roles (el observador solo mira). */
const PUEDEN_CAMBIAR = ["OWNER", "ADMIN", "MANAGER", "ADVISOR"];
/** Quienes deciden que la IA responda sola a los clientes. */
const DECIDEN_RESPONDER_SOLA = ["OWNER", "ADMIN"];

/**
 * Tarjeta «Entrenamiento»: interruptor que guarda al instante y acierto de la IA. La ve y la usa cualquier cargo de la
 * cuenta; llaves e instrucciones siguen reservadas a dueño y administrador, en otra parte de la página.
 */
export function EntrenamientoCard() {
  const account = useActiveAccount();
  const { data: training, isPending } = useTrainingStats();
  const cambiar = useSetTrainingMode();
  const puede = !!account && PUEDEN_CAMBIAR.includes(account.role);
  const decide = !!account && DECIDEN_RESPONDER_SOLA.includes(account.role);

  if (isPending || !training) return <Skeleton className="h-48 rounded-2xl" />;

  // Mientras se guarda se muestra lo pedido, para que el interruptor no «rebote».
  const encendido = cambiar.isPending ? !!cambiar.variables : training.trainingMode;
  // Apagarlo dejaría a la IA escribiendo sola a los clientes: eso solo lo decide un dueño o administrador.
  const apagarloLaDejaSola = encendido && training.enabled && training.autoReply && !decide;

  return (
    <Card data-testid="entrenamiento">
      <CardHeader title="Entrenamiento" description="Con el entrenamiento activo la IA no escribe sola: deja su respuesta en el cuadro del chat y una persona la envía, la corrige o la descarta." />
      <div className="space-y-4 p-5">
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Modo entrenamiento
          <Switch checked={encendido} onCheckedChange={(x) => cambiar.mutate(x)} disabled={!puede || cambiar.isPending || apagarloLaDejaSola} label="Modo entrenamiento" />
        </label>
        {!puede ? <p className="text-sm text-muted">Tu cargo solo puede mirar el entrenamiento.</p> : null}
        {puede && apagarloLaDejaSola ? (
          <p data-testid="apagar-solo-dueno" className="text-sm text-muted">
            Para apagarlo pídeselo a un dueño o administrador: sin el entrenamiento, la IA respondería sola a los clientes.
          </p>
        ) : null}
        {training.trainingMode && !training.enabled ? (
          <p role="status" data-testid="agente-apagado" className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted">
            El agente de IA está apagado en toda la cuenta, así que todavía no propondrá nada. Un administrador puede encenderlo en «Agente de IA».
          </p>
        ) : null}
        {training.resolved > 0 && training.accuracy !== null ? (
          <div className="space-y-2">
            <p className="font-display text-2xl font-bold" data-testid="acierto">
              {Math.round(training.accuracy * 100)} % de acierto
            </p>
            <p className="text-sm text-muted">
              {training.hits} de las últimas {training.resolved} respuestas se enviaron igual o con un cambio pequeño.
            </p>
            <p className="text-sm" data-testid="recomendacion">
              {training.ready
                ? "Ya acierta lo suficiente: puedes apagar el entrenamiento y encender «Responde solo». Tú decides cuándo."
                : `Todavía no es momento de dejarla sola: hacen falta al menos 30 respuestas revisadas y 90 % de acierto (van ${training.resolved}).`}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted" data-testid="sin-datos-entrenamiento">
            Aún no hay respuestas revisadas. Enciende el entrenamiento y la IA irá dejando sus propuestas en los chats nuevos.
          </p>
        )}
        {training.improvement ? <MejoraConLecciones mejora={training.improvement} /> : null}
      </div>
    </Card>
  );
}
