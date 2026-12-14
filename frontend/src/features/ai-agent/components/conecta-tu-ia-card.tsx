"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useAiUsage, useProviders, useSaveProviders } from "../hooks/use-ai-agent";
import { MAX_LLAVES, cadenaIncluida, llavesPropias, nombreProveedor } from "./guia-cadena";
import { GuiaConectarIa } from "./guia-conectar-ia";

const GRANDE = "min-h-11 min-w-11";

/**
 * La vista simple de la IA de la cuenta: «IA incluida» (las llaves gratuitas de Redzy) o «Mi propia IA» (hasta tres llaves
 * de la persona, encadenadas), con la guía para conectarlas y cuánto ha respondido cada una, sin palabras técnicas.
 * Solo dueño y administrador llegan aquí (la pestaña «Proveedores» no se ofrece a otros cargos).
 */
export function ConectaTuIaCard() {
  const { data, isPending } = useProviders("ATENCION");
  const { data: uso } = useAiUsage();
  const guardar = useSaveProviders("ATENCION");
  const [confirmando, setConfirmando] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // «Conectar mi IA» del aviso de la bandeja llega con ?guia=1: la guía nace abierta y la dirección se limpia.
  const pedida = params.get("guia") === "1";
  const [abierta, setAbierta] = useState(pedida);

  useEffect(() => {
    if (!pedida) return;
    router.replace(`${pathname}?pestana=proveedores`, { scroll: false });
  }, [pedida, pathname, router]);

  if (isPending || !data) return <Skeleton className="h-48 rounded-2xl" />;

  const propias = llavesPropias(data);
  const propia = propias.length > 0;
  // Cuánto respondió cada proveedor este mes (el servidor cuenta por modelo, aquí se junta por proveedor).
  const respuestas = (provider: string) => (uso?.byModel ?? []).filter((m) => m.provider === provider).reduce((n, m) => n + m.calls, 0);

  return (
    <Card data-testid="conecta-tu-ia">
      <CardHeader title="Tu IA" description="Redzy responde con la IA incluida en tu plan o con la tuya, para no depender del tope diario." />
      <div className="space-y-4 p-5">
        <div role="group" aria-label="Qué IA usa tu cuenta" className="grid gap-2 sm:grid-cols-2">
          <div data-testid="motor-incluida" aria-current={!propia} className={cn("rounded-xl border p-3.5", !propia ? "border-brand bg-brand-soft" : "border-border")}>
            <p className="flex items-center gap-2 font-semibold">
              <Sparkles className="size-4 text-brand" /> IA incluida {!propia ? <span className="text-[12px] font-medium text-brand">· En uso</span> : null}
            </p>
            <p className="mt-1 text-[13px] text-muted">Funciona sin configurar nada, con un tope de respuestas por día.</p>
            {propia ? (
              <Button type="button" size="sm" variant="secondary" className={cn("mt-3", GRANDE)} data-testid="volver-incluida" onClick={() => setConfirmando(true)}>
                Volver a la IA incluida
              </Button>
            ) : null}
          </div>
          <div data-testid="motor-propia" aria-current={propia} className={cn("rounded-xl border p-3.5", propia ? "border-brand bg-brand-soft" : "border-border")}>
            <p className="flex items-center gap-2 font-semibold">
              <KeyRound className="size-4 text-brand" /> Mi propia IA {propia ? <span className="text-[12px] font-medium text-brand">· En uso</span> : null}
            </p>
            <p className="mt-1 text-[13px] text-muted">Conectas hasta {MAX_LLAVES} llaves gratuitas. Si una se agota, responde la siguiente.</p>
          </div>
        </div>

        {propia ? (
          <ul data-testid="llaves-conectadas" className="divide-y divide-border rounded-xl border border-border">
            {propias.map((c, i) => (
              <li key={c.id ?? i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5 text-sm">
                <span className="min-w-0 break-words">
                  <span className="font-semibold">{i === 0 ? "Principal" : `Respaldo ${i}`}</span> · {nombreProveedor(c.provider)} <span className="text-muted">{c.keyMask}</span>
                </span>
                <span data-testid={`consumo-${c.provider}`} className="text-[13px] text-muted">
                  {uso ? `${respuestas(c.provider)} respuestas este mes` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {propia && uso && uso.totals.fallbackCalls > 0 ? (
          <p className="text-[13px] text-muted">Este mes, {uso.totals.fallbackCalls} {uso.totals.fallbackCalls === 1 ? "respuesta salió" : "respuestas salieron"} de una llave de respaldo.</p>
        ) : null}

        <Button type="button" variant="primary" className={GRANDE} data-testid="conectar-mi-ia" onClick={() => setAbierta(true)}>
          {propia ? (propias.length < MAX_LLAVES ? "Agregar o cambiar una llave" : "Cambiar una llave") : "Conectar mi IA"}
        </Button>

        {confirmando ? (
          <div role="alertdialog" aria-label="Volver a la IA incluida" className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3.5 text-sm">
            <p>Se borrarán tus llaves guardadas y Redzy volverá a usar la IA incluida. ¿Seguir?</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" className={GRANDE} onClick={() => setConfirmando(false)}>
                Cancelar
              </Button>
              <Button type="button" variant="danger" className={GRANDE} data-testid="confirmar-incluida" loading={guardar.isPending} onClick={() => guardar.mutate(cadenaIncluida(data), { onSuccess: () => setConfirmando(false) })}>
                Sí, volver
              </Button>
            </div>
          </div>
        ) : null}
        <p className="text-[12.5px] text-muted">Tus llaves se guardan cifradas y nunca se muestran completas. Quien no es dueño ni administrador no puede verlas.</p>
      </div>
      <GuiaConectarIa open={abierta} onOpenChange={setAbierta} />
    </Card>
  );
}
