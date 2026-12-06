"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Aviso, Badge, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useTemplates } from "@/features/inbox/hooks/use-inbox";
import { ARCHIVOS } from "@/features/inbox/lib/plantilla-borrador";
import { CATEGORY_LABEL, filtrarPlantillas, nombreIdioma, nombreLegible } from "@/features/inbox/lib/plantillas";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { canalesDeEnvio, claveDePlantilla, plantillasDelCanal, valoresDeVista, type Borrador } from "../lib/borrador";
import { VistaMensaje } from "./vista-mensaje";
import { useState } from "react";

/** Paso 1: nombre, número desde el que sale y plantilla aprobada, con el mensaje tal como llegará. */
export function PasoPlantilla({ borrador, onCambio }: { borrador: Borrador; onCambio: (cambios: Partial<Borrador>) => void }) {
  const canales = useChannels();
  const plantillas = useTemplates();
  const [busqueda, setBusqueda] = useState("");
  const rol = useActiveAccount()?.role;

  if (canales.isPending || plantillas.isPending) return <div role="status" aria-label="Cargando"><Skeleton className="h-48 rounded-2xl" /></div>;
  if (canales.error || plantillas.error) {
    return <Aviso>No pudimos cargar los números y las plantillas. Recarga la página para intentarlo de nuevo.</Aviso>;
  }

  const numeros = canalesDeEnvio(canales.data);
  const canal = numeros.find((c) => c.id === borrador.channelId);
  const ofrecidas = plantillasDelCanal(plantillas.data, canal);
  const visibles = filtrarPlantillas(ofrecidas, { texto: busqueda });
  const elegida = ofrecidas.find((t) => claveDePlantilla(t) === borrador.plantilla);

  if (!numeros.length) {
    return (
      <EmptyState
        compact
        title="No hay un número de WhatsApp conectado"
        description="Para enviar una difusión hace falta un número de WhatsApp conectado. Un propietario o administrador lo conecta en Ajustes → Canales."
        action={rol === "OWNER" || rol === "ADMIN" ? <Link href="/ajustes?tab=canales" className={buttonVariants({ variant: "secondary", size: "sm" })}>Ir a Ajustes → Canales</Link> : null}
      />
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-2 md:items-start">
      <div className="min-w-0 space-y-4">
        <Field label="Nombre de la difusión" hint="Solo lo ves tú y tu equipo; también sale en el chat de cada persona.">
          <Input value={borrador.name} maxLength={120} placeholder="Por ejemplo: Promo de diciembre" onChange={(e) => onCambio({ name: e.target.value })} aria-label="Nombre de la difusión" />
        </Field>
        <Field label="Número de WhatsApp" hint="Desde este número sale el mensaje.">
          <Select
            aria-label="Número de WhatsApp"
            value={borrador.channelId}
            onChange={(e) => {
              const nuevo = numeros.find((c) => c.id === e.target.value);
              const sigue = plantillasDelCanal(plantillas.data, nuevo).some((t) => claveDePlantilla(t) === borrador.plantilla);
              // Una plantilla que el nuevo número no tiene se quita, junto con lo que se había puesto para ella.
              onCambio({ channelId: e.target.value, ...(sigue ? {} : { plantilla: "", origenes: {}, archivoId: null }) });
            }}
          >
            <option value="">Elige un número</option>
            {numeros.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>

        <div>
          <p className="mb-1.5 text-[13px] font-medium">Plantilla aprobada</p>
          {!canal ? (
            <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-[13px] text-muted">Elige primero el número de WhatsApp para ver sus plantillas.</p>
          ) : !ofrecidas.length ? (
            <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-[13px] text-muted">
              Este número no tiene plantillas aprobadas que Redzy sepa enviar. Un propietario o administrador puede traerlas desde Meta en Ajustes → Canales, con «Actualizar plantillas».
            </p>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                <Input type="search" aria-label="Buscar plantilla" placeholder="Buscar por nombre o por texto" className="pl-9" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
              </div>
              {visibles.length ? (
                <ul className="space-y-2">
                  {visibles.map((t) => {
                    const activa = claveDePlantilla(t) === borrador.plantilla;
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          aria-pressed={activa}
                          onClick={() => onCambio({ plantilla: claveDePlantilla(t), origenes: {}, archivoId: null })}
                          className={`w-full rounded-xl border p-3 text-left transition hover:bg-surface-2/60 ${activa ? "border-brand bg-brand-soft/40 ring-2 ring-brand/30" : "border-border hover:border-brand/40"}`}
                        >
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-[13.5px] font-semibold break-words">{nombreLegible(t.name)}</span>
                            <Badge tone={t.category === "MARKETING" ? "warning" : "neutral"}>{CATEGORY_LABEL[t.category]}</Badge>
                            {t.structure.headerMedia ? <Badge tone="neutral">Con {ARCHIVOS[t.structure.headerMedia].nombre.toLowerCase()}</Badge> : null}
                          </span>
                          <span className="mt-0.5 block text-[11px] break-all text-muted">
                            {t.name} · {nombreIdioma(t.language)}
                          </span>
                          <span className="mt-1 line-clamp-2 text-[13px] break-words text-foreground/80">{t.structure.body}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-[13px] break-words text-muted">Ninguna plantilla coincide con «{busqueda.trim()}».</p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="min-w-0 space-y-2">
        <p className="text-[13px] font-medium">Así llegará el mensaje</p>
        {elegida ? <VistaMensaje template={elegida} valores={valoresDeVista(elegida, borrador)} /> : <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-[13px] text-muted">Elige una plantilla para ver el mensaje.</p>}
      </div>
    </div>
  );
}
