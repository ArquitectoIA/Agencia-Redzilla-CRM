"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, LifeBuoy, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Aviso } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { TutorialConexion } from "@/features/ayuda/components/tutorial-conexion";
import { useNumeroSoporte } from "@/features/shell/hooks/use-numero-soporte";
import { enlaceDeAyuda } from "@/features/shell/soporte";
import { cn } from "@/lib/utils";
import { useConfigGuiada, useSettingsMutations } from "../hooks/use-settings";
import type { Channel } from "../api/settings.service";
import { abrirAsistenteMeta, AsistenteError, cancelarAsistente, esNavegadorIncrustado, precargarSdk } from "../lib/asistente-meta";

type Paso = { tipo: "inicio" } | { tipo: "meta" } | { tipo: "guardando" } | { tipo: "cancelado" } | { tipo: "error"; mensaje: string; sinAsistente?: boolean } | { tipo: "listo"; canal: Channel };

/** Un enlace que se ve y se toca como botón (mínimo 44 px de alto en celular). */
const botonEnlace = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium text-foreground hover:bg-surface-2";

/** «573001234567» → «+573001234567»: el número viene limpio, solo dígitos. */
const verNumero = (digitos: string | null) => (digitos ? `+${digitos.replace(/\D/g, "")}` : "");

/**
 * B1 · Conexión guiada de WhatsApp. El cliente toca un botón, sigue el asistente oficial de Meta y vuelve con el número «Conectado»;
 * no pega ningún dato. El tutorial y el WhatsApp de asistencia quedan a la vista todo el tiempo.
 */
export function ConectarWhatsapp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <HojaInferior open={open} onOpenChange={(v) => !v && onClose()} title="Conectar WhatsApp" description="Sigue el asistente oficial de Meta. No tienes que copiar ni pegar nada.">
      {/* El contenido se desmonta al cerrar: así la hoja siempre abre en el primer paso. */}
      <Contenido onClose={onClose} />
    </HojaInferior>
  );
}

function Contenido({ onClose }: { onClose: () => void }) {
  const cuenta = useActiveAccount();
  const config = useConfigGuiada(true);
  const { conectarGuiada } = useSettingsMutations();
  const [paso, setPaso] = useState<Paso>({ tipo: "inicio" });
  // El número de asistencia lo fija el equipo en el administrador (A7); sin uno guardado se usa el del servidor.
  const numeroSoporte = useNumeroSoporte();
  const ayuda = enlaceDeAyuda(cuenta?.name, numeroSoporte);
  const ocupado = paso.tipo === "meta" || paso.tipo === "guardando";
  const disponible = Boolean(config.data?.disponible);
  // El SDK de Meta se carga ya, no al tocar: si no, el navegador puede bloquear la ventana por tardar. Al cerrar la hoja se suelta lo pendiente.
  useEffect(() => {
    if (disponible) precargarSdk();
  }, [disponible]);
  useEffect(() => cancelarAsistente, []);

  async function conectar() {
    if (!config.data?.disponible || ocupado) return;
    setPaso({ tipo: "meta" });
    try {
      const resultado = await abrirAsistenteMeta(config.data);
      setPaso({ tipo: "guardando" });
      const canal = await conectarGuiada.mutateAsync({ code: resultado.code, wabaId: resultado.wabaId, ...(resultado.phoneNumberId ? { phoneNumberId: resultado.phoneNumberId } : {}), ...(resultado.coexistencia ? { coexistencia: true } : {}) });
      toast.success("WhatsApp conectado");
      setPaso({ tipo: "listo", canal });
    } catch (error) {
      if (error instanceof AsistenteError) {
        if (error.motivo === "CANCELADO") return setPaso({ tipo: "cancelado" });
        const mensaje = error.motivo === "SDK" ? "No pudimos abrir el asistente de Meta. Revisa que tu navegador no bloquee ventanas emergentes." : `${error.message} Inténtalo de nuevo.`;
        return setPaso({ tipo: "error", mensaje });
      }
      setPaso({ tipo: "error", mensaje: error instanceof Error ? error.message : "No se pudo conectar. Inténtalo de nuevo." });
    }
  }

  /** En el celular, Meta a veces no deja terminar este paso: el enlace se manda a quien lo abrirá en un computador. */
  async function enviarEnlace() {
    const url = `${window.location.origin}/ajustes?tab=canales`;
    try {
      if (navigator.share) return await navigator.share({ title: "Conectar WhatsApp en Redzy", url });
      await navigator.clipboard.writeText(url);
      toast.success("Enlace copiado. Pégalo en un mensaje o correo y ábrelo desde tu computador.");
    } catch {
      // Cerrar la hoja de compartir no es un error.
    }
  }

  const noDisponible = config.data && !config.data.disponible;
  return (
    <div className="space-y-4">
      {paso.tipo === "listo" ? (
        <div role="status" className="rounded-xl bg-surface-2 p-4 text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden />
          <p className="mt-2 font-display text-lg font-bold">Conectado</p>
          <p className="mt-1 text-sm break-words">{paso.canal.name}</p>
          <p className="text-sm break-words text-muted">{verNumero(paso.canal.displayIdentifier)}</p>
          {paso.canal.settings?.mode === "COEXISTENCE" ? <p className="mt-2 text-[13px] text-muted">Tu app de WhatsApp Business del teléfono sigue funcionando.</p> : null}
        </div>
      ) : (
        <>
          <TutorialConexion />
          <p className="text-[13px] text-muted">Puedes conectar un número nuevo o uno que ya uses en la app de WhatsApp Business de tu teléfono: esa app sigue funcionando.</p>
        </>
      )}

      {paso.tipo === "meta" ? <Aviso tone="info">Sigue los pasos en la ventana de Meta. Si no la ves, revisa que tu navegador no la haya bloqueado.</Aviso> : null}
      {paso.tipo === "guardando" ? <Aviso tone="info">Guardando tu conexión…</Aviso> : null}
      {paso.tipo === "cancelado" ? <Aviso tone="warning">Cerraste el asistente de Meta antes de terminar. Puedes retomarlo cuando quieras.</Aviso> : null}
      {paso.tipo === "error" ? <Aviso>{paso.mensaje}</Aviso> : null}
      {noDisponible ? <Aviso tone="warning">La conexión guiada todavía no está lista en este servidor. Escríbenos por WhatsApp y el equipo te ayuda a conectar.</Aviso> : null}
      {config.isError ? <Aviso>No pudimos preparar la conexión. {config.error.message}</Aviso> : null}
      {esNavegadorIncrustado() && paso.tipo !== "listo" ? <Aviso tone="warning">Estás en el navegador de otra app (Facebook, Instagram…). Meta puede no dejar terminar aquí: ábrelo en Chrome o Safari, o hazlo desde un computador.</Aviso> : null}

      {paso.tipo !== "listo" ? (
        <div className="space-y-2">
          <a href={ayuda} target="_blank" rel="noopener noreferrer" className={botonEnlace}>
            <LifeBuoy className="size-4" aria-hidden /> Escribir al WhatsApp de asistencia
          </a>
          {/* El mismo enlace de siempre: esta hoja tapa las barras donde está «Ayuda». */}
          <a href={ayuda} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center text-[13px] font-medium text-brand underline-offset-4 hover:underline">
            ¿Necesitas ayuda para conectar?
          </a>
          <button type="button" onClick={enviarEnlace} className="flex min-h-11 w-full items-center justify-center gap-2 text-[13px] font-medium text-muted underline-offset-4 hover:text-foreground hover:underline">
            <Send className="size-3.5" aria-hidden /> ¿Estás en el celular y no avanza? Envíate el enlace para hacerlo desde un computador
          </button>
        </div>
      ) : null}

      {/* El botón principal va al final y, en celular, pegado abajo: queda a la mano aunque el contenido se desplace. */}
      <div className={cn("sticky bottom-0 -mx-4 border-t border-border bg-surface px-4 pt-3 pb-1")}>
        {paso.tipo === "listo" ? (
          <Button type="button" variant="primary" size="lg" className="min-h-11 w-full" onClick={onClose}>
            Listo
          </Button>
        ) : (
          <Button type="button" variant="primary" size="lg" className="min-h-11 w-full" loading={ocupado} disabled={!config.data?.disponible} onClick={conectar}>
            {paso.tipo === "error" || paso.tipo === "cancelado" ? "Intentar de nuevo" : "Conectar WhatsApp"}
          </Button>
        )}
      </div>
    </div>
  );
}
