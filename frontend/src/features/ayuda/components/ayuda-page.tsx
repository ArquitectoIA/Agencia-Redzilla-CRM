"use client";

import { useState } from "react";
import { Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { IconoWhatsApp } from "@/features/auth/components/canal-icons";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { VentanaDeBienvenida } from "@/features/bienvenida/components/ventana-de-bienvenida";
import { esPlanDemo } from "@/features/shell/planes";
import { useNumeroSoporte } from "@/features/shell/hooks/use-numero-soporte";
import { enlaceDeAyuda } from "@/features/shell/soporte";
import { Aprende } from "./aprende";

/**
 * Sección «Ayuda» (C1, módulo M13): escribir al equipo por WhatsApp, el grupo de soporte de quien paga,
 * volver a ver la bienvenida y «Aprende». Es una pantalla más de la app, igual en computador y en celular.
 * Sigue abierta con la cuenta bloqueada por falta de pago (A4): la ayuda no se cierra.
 */
export function AyudaPage() {
  const cuenta = useActiveAccount();
  const numeroSoporte = useNumeroSoporte();
  const [bienvenida, setBienvenida] = useState(false);
  const pago = Boolean(cuenta?.plan) && !esPlanDemo(cuenta?.plan);
  const grupo = cuenta?.grupoSoporteUrl?.startsWith("https://chat.whatsapp.com/") ? cuenta.grupoSoporteUrl : null;

  return (
    <PageContainer className="max-w-3xl space-y-4">
      <PageHeader title="Ayuda" description="Escríbenos por WhatsApp, mira de nuevo la bienvenida o aprende con videos cortos." />

      <Card>
        <CardHeader title="Escríbenos" description="El mensaje ya lleva el nombre de tu cuenta." />
        <div className="flex flex-col gap-3 px-5 py-4">
          <Button asChild variant="primary" size="lg" className="h-12 sm:w-fit">
            <a href={enlaceDeAyuda(cuenta?.name, numeroSoporte)} target="_blank" rel="noopener noreferrer">
              <IconoWhatsApp className="size-4" /> Escribir por WhatsApp
            </a>
          </Button>
          <p className="text-[13px] text-muted">{!pago ? "Al pagar tendrás un grupo de soporte dedicado." : grupo ? "Tu grupo de soporte dedicado ya está listo." : "Tu grupo estará listo pronto."}</p>
          {pago && grupo ? (
            <Button asChild size="lg" className="h-12 sm:w-fit">
              <a href={grupo} target="_blank" rel="noopener noreferrer">
                <Users /> Abrir mi grupo de soporte
              </a>
            </Button>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardHeader title="Bienvenida" description="Redzy te vuelve a dar la bienvenida y te muestra por dónde empezar." />
        <div className="px-5 py-4">
          <Button size="lg" className="h-12 w-full sm:w-fit" onClick={() => setBienvenida(true)}>
            <Sparkles /> Ver la bienvenida otra vez
          </Button>
        </div>
      </Card>

      <Card className="px-5 pb-5">
        <Aprende />
      </Card>

      <VentanaDeBienvenida open={bienvenida} onCerrar={() => setBienvenida(false)} />
    </PageContainer>
  );
}
