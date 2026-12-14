"use client";

import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, KeyRound, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso, Badge, Card, CardHeader, Input, Skeleton } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { formatNumber, timeAgo } from "@/lib/format";
import { adminService, type KeySlot, type PlatformKeyProvider, type PlatformKeySlot } from "../api/admin.service";
import { usePlanCaps, usePlatformAiAccounts, usePlatformKeys } from "../hooks/use-admin";

const SLOT_LABEL: Record<KeySlot, string> = { PRIMARY: "Llave principal", BACKUP: "Llave de respaldo" };
const SOURCE: Record<PlatformKeyProvider["source"], { label: string; tone: "success" | "warning" | "danger" }> = {
  panel: { label: "Usa la del panel", tone: "success" },
  servidor: { label: "Usa la del servidor", tone: "warning" },
  ninguna: { label: "Sin llave", tone: "danger" },
};
const ACCION: Record<string, string> = { SET: "puso o cambió", REMOVE: "quitó", TEST: "probó" };
const PROVEEDOR: Record<string, string> = { groq: "Groq", gemini: "Gemini", openrouter: "OpenRouter", openai: "OpenAI", anthropic: "Anthropic" };

/** Botón táctil: al menos 44 px de alto en el celular. */
const TACTIL = "min-h-11 md:min-h-9";

/**
 * Ventana que en el celular sube desde abajo y se cierra con la «X», tocando fuera o deslizando hacia abajo;
 * en el computador queda centrada. El botón principal va fijo abajo para que el teclado no lo tape.
 */
function Ventana({ open, onOpenChange, title, description, children, footer }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; children: React.ReactNode; footer: React.ReactNode }) {
  const inicio = useRef<number | null>(null);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          data-testid="ventana-llave"
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col rounded-t-2xl border border-border bg-surface shadow-pop outline-none data-[state=closed]:animate-sheet-down data-[state=open]:animate-sheet-up sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:data-[state=open]:animate-dialog-in"
        >
          <div
            className="flex shrink-0 touch-none justify-center pt-2 sm:hidden"
            aria-hidden
            onTouchStart={(e) => (inicio.current = e.touches[0].clientY)}
            onTouchMove={(e) => {
              if (inicio.current !== null && e.touches[0].clientY - inicio.current > 70) {
                inicio.current = null;
                onOpenChange(false);
              }
            }}
          >
            <span className="h-1.5 w-10 rounded-full bg-border" />
          </div>
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-3">
            <div className="min-w-0">
              <DialogPrimitive.Title className="font-display text-lg font-bold break-words">{title}</DialogPrimitive.Title>
              {description ? <DialogPrimitive.Description className="mt-1 text-sm text-muted">{description}</DialogPrimitive.Description> : <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Cerrar">
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-surface px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">{footer}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function useRefrescar() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["admin"] });
}

function EditarLlave({ proveedor, slot, onClose }: { proveedor: PlatformKeyProvider; slot: PlatformKeySlot; onClose: () => void }) {
  const refrescar = useRefrescar();
  const [llave, setLlave] = useState("");
  const guardar = useMutation({
    mutationFn: () => adminService.setPlatformKey(proveedor.provider, slot.slot, llave.trim()),
    onSuccess: () => {
      // La llave se borra de la pantalla en cuanto se guarda: de ahí en adelante solo se ve el final.
      setLlave("");
      refrescar();
      toast.success("Llave guardada. Pruébala para comprobar que funciona.");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const quitar = useMutation({
    mutationFn: () => adminService.removePlatformKey(proveedor.provider, slot.slot),
    onSuccess: () => {
      refrescar();
      toast.success("Llave quitada");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Ventana
      open
      onOpenChange={(v) => !v && onClose()}
      title={`${slot.set ? "Cambiar" : "Poner"} la ${SLOT_LABEL[slot.slot].toLowerCase()} de ${proveedor.label}`}
      description={slot.set ? `Hoy termina en ${slot.masked}. La nueva reemplaza a la actual y no se puede volver a ver.` : "Pégala aquí. Después de guardarla solo se verá el final."}
      footer={
        <>
          <Button className={`${TACTIL} w-full sm:w-auto`} variant="primary" loading={guardar.isPending} disabled={llave.trim().length < 8 || quitar.isPending} onClick={() => guardar.mutate()}>
            Guardar llave
          </Button>
          {slot.set ? (
            <Button className={`${TACTIL} w-full sm:w-auto`} variant="danger" loading={quitar.isPending} disabled={guardar.isPending} onClick={() => quitar.mutate()}>
              Quitar llave
            </Button>
          ) : null}
        </>
      }
    >
      <label htmlFor="llave-plataforma" className="mb-1.5 block text-[13px] font-medium">
        Llave de {proveedor.label}
      </label>
      <Input
        id="llave-plataforma"
        name="llave-plataforma"
        type="password"
        inputMode="text"
        autoComplete="new-password"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        data-1p-ignore
        className="h-11 text-base sm:text-sm"
        placeholder="Pega la llave completa"
        value={llave}
        onChange={(e) => setLlave(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && llave.trim().length >= 8 && guardar.mutate()}
      />
      <p className="mt-2 text-xs text-muted">La llave viaja cifrada, se guarda cifrada y nunca vuelve a mostrarse completa.</p>
    </Ventana>
  );
}

function FilaLlave({ proveedor, slot }: { proveedor: PlatformKeyProvider; slot: PlatformKeySlot }) {
  const refrescar = useRefrescar();
  const [editando, setEditando] = useState(false);
  const probar = useMutation({
    mutationFn: () => adminService.testPlatformKey(proveedor.provider, slot.slot),
    onSuccess: (r) => {
      refrescar();
      if (r.ok) toast.success(`La llave de ${proveedor.label} responde (${r.ms} ms)`);
      else toast.error(`La llave no respondió: ${r.error ?? "sin detalle"}`);
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`llave-${proveedor.provider}-${slot.slot}`}>
      <div className="min-w-0 space-y-1">
        <p className="text-[13px] font-medium">{SLOT_LABEL[slot.slot]}</p>
        {slot.set ? (
          <>
            <p className="font-mono text-sm tabular break-all" data-testid="llave-enmascarada">
              {slot.masked}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {slot.lastTestOk === null ? (
                <span>Sin probar todavía</span>
              ) : slot.lastTestOk ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <CheckCircle2 className="size-3.5" /> Funcionó {slot.lastTestAt ? timeAgo(slot.lastTestAt) : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-danger">
                  <XCircle className="size-3.5" /> No respondió {slot.lastTestAt ? timeAgo(slot.lastTestAt) : ""}
                </span>
              )}
              {slot.updatedBy ? <span>· Cambió {slot.updatedBy}</span> : null}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">{slot.slot === "PRIMARY" && proveedor.serverHasKey ? "Sin llave en el panel: se usa la del servidor." : "Sin poner"}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
        {slot.set ? (
          <Button className={TACTIL} variant="secondary" loading={probar.isPending} onClick={() => probar.mutate()}>
            Probar
          </Button>
        ) : null}
        <Button className={TACTIL} variant={slot.set ? "subtle" : "primary"} onClick={() => setEditando(true)}>
          <KeyRound /> {slot.set ? "Cambiar" : "Poner llave"}
        </Button>
      </div>
      {editando ? <EditarLlave proveedor={proveedor} slot={slot} onClose={() => setEditando(false)} /> : null}
    </div>
  );
}

function TopeDelPlan({ plan, dailyCap, accounts, defaultCap }: { plan: string; dailyCap: number | null; accounts: number; defaultCap: number }) {
  const refrescar = useRefrescar();
  const [valor, setValor] = useState(String(dailyCap ?? defaultCap));
  const nuevo = Number(valor);
  const valido = valor.trim() !== "" && Number.isInteger(nuevo) && nuevo >= 0 && nuevo <= 1_000_000;
  const guardar = useMutation({
    mutationFn: () => adminService.setPlanCap(plan, nuevo),
    onSuccess: () => {
      refrescar();
      toast.success(`Tope del plan ${plan} guardado`);
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-end sm:justify-between" data-testid={`tope-${plan}`}>
      <div className="min-w-0">
        <p className="text-sm font-medium break-words">{plan}</p>
        <p className="text-xs text-muted">
          {formatNumber(accounts)} {accounts === 1 ? "cuenta" : "cuentas"}
          {dailyCap === null ? " · sin tope propio, usa el general" : ""}
        </p>
      </div>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={`tope-${plan}`} className="mb-1 block text-xs text-muted">
            Llamadas al día por cuenta
          </label>
          <Input id={`tope-${plan}`} type="number" inputMode="numeric" min={0} max={1000000} className="h-11 text-base sm:h-10 sm:w-40 sm:text-sm" value={valor} onChange={(e) => setValor(e.target.value)} />
        </div>
        <Button className={TACTIL} variant="primary" disabled={!valido || nuevo === dailyCap} loading={guardar.isPending} onClick={() => guardar.mutate()}>
          Guardar
        </Button>
      </div>
    </div>
  );
}

export function PlatformAiPage() {
  const { data: llaves, error } = usePlatformKeys();
  const { data: topes } = usePlanCaps();
  const { data: cuentas } = usePlatformAiAccounts();
  const [filtro, setFiltro] = useState<"TODAS" | "ARRANQUE" | "PROPIA">("TODAS");
  const visibles = (cuentas ?? []).filter((c) => filtro === "TODAS" || c.via === filtro);
  const delArranque = (cuentas ?? []).filter((c) => c.via === "ARRANQUE").length;

  return (
    <PageContainer className="space-y-6">
      <PageHeader title="IA de la plataforma" description="Las llaves de la IA de arranque, el tope diario por plan y qué cuentas usan cada vía. Las llaves nunca se muestran completas." />
      {error ? <Aviso>No se pudo cargar la IA de la plataforma: {(error as Error).message}</Aviso> : null}

      <section aria-labelledby="t-llaves" className="space-y-3">
        <h2 id="t-llaves" className="font-display text-lg font-bold">
          Llaves por proveedor
        </h2>
        {!llaves ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {llaves.providers.map((p) => (
              <Card key={p.provider} className="p-4" data-testid={`proveedor-${p.provider}`}>
                <CardHeader
                  title={p.label}
                  description={p.free ? "Plan gratuito" : "De pago"}
                  action={<Badge tone={SOURCE[p.source].tone}>{SOURCE[p.source].label}</Badge>}
                />
                <div className="mt-3 space-y-3">
                  {p.slots.map((s) => (
                    <FilaLlave key={s.slot} proveedor={p} slot={s} />
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
        <p className="text-xs text-muted">Se usa primero la llave principal; si falla, la de respaldo; y al final la del servidor, si la tiene.</p>
      </section>

      <section aria-labelledby="t-topes" className="space-y-3">
        <h2 id="t-topes" className="font-display text-lg font-bold">
          Tope diario de IA de arranque por plan
        </h2>
        {!topes ? (
          <Skeleton className="h-32 rounded-2xl" />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {topes.plans.map((t) => (
              <TopeDelPlan key={`${t.plan}-${t.dailyCap}`} plan={t.plan} dailyCap={t.dailyCap} accounts={t.accounts} defaultCap={topes.defaultCap} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="t-cuentas" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="t-cuentas" className="font-display text-lg font-bold">
              Cuentas y su IA
            </h2>
            <p className="text-sm text-muted">{cuentas ? `${formatNumber(delArranque)} de ${formatNumber(cuentas.length)} usan la IA de arranque.` : "Cargando…"}</p>
          </div>
          <div role="group" aria-label="Filtrar cuentas por vía" className="flex gap-2">
            {(["TODAS", "ARRANQUE", "PROPIA"] as const).map((f) => (
              <Button key={f} className={TACTIL} size="sm" variant={filtro === f ? "primary" : "secondary"} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
                {f === "TODAS" ? "Todas" : f === "ARRANQUE" ? "De arranque" : "Propia"}
              </Button>
            ))}
          </div>
        </div>
        {!cuentas ? (
          <Skeleton className="h-48 rounded-2xl" />
        ) : (
          <>
            {/* Computador: tabla. Celular: una tarjeta por cuenta, sin desplazar de lado. */}
            <Card className="hidden overflow-hidden md:block">
              <table className="w-full text-sm" data-testid="tabla-cuentas">
                <thead className="bg-surface-2 text-left text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Cuenta</th>
                    <th className="px-4 py-2.5 font-medium">Plan</th>
                    <th className="px-4 py-2.5 font-medium">Vía</th>
                    <th className="px-4 py-2.5 text-right font-medium">Consumo de hoy</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((c) => (
                    <tr key={c.id} className="border-t border-border">
                      <td className="px-4 py-2.5 font-medium">{c.name}</td>
                      <td className="px-4 py-2.5">{c.plan}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={c.via === "PROPIA" ? "info" : "neutral"}>{c.via === "PROPIA" ? "IA propia" : "IA de arranque"}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular">{c.via === "PROPIA" ? `${formatNumber(c.callsToday)} de arranque` : `${formatNumber(c.callsToday)} de ${formatNumber(c.dailyCap)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <ul className="space-y-2 md:hidden" data-testid="lista-cuentas">
              {visibles.map((c) => (
                <li key={c.id} className="rounded-xl border border-border bg-surface p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 font-medium break-words">{c.name}</p>
                    <Badge tone={c.via === "PROPIA" ? "info" : "neutral"}>{c.via === "PROPIA" ? "IA propia" : "IA de arranque"}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Plan {c.plan} · Hoy: {c.via === "PROPIA" ? `${formatNumber(c.callsToday)} de arranque` : `${formatNumber(c.callsToday)} de ${formatNumber(c.dailyCap)}`}
                  </p>
                </li>
              ))}
            </ul>
            {visibles.length === 0 ? <p className="text-sm text-muted">No hay cuentas con esa vía.</p> : null}
          </>
        )}
      </section>

      {llaves && llaves.changes.length > 0 ? (
        <section aria-labelledby="t-cambios" className="space-y-3">
          <h2 id="t-cambios" className="font-display text-lg font-bold">
            Últimos cambios en las llaves
          </h2>
          <Card className="divide-y divide-border">
            {llaves.changes.map((c) => (
              <p key={c.id} className="px-4 py-2.5 text-sm break-words">
                <span className="font-medium">{c.by ?? "Alguien del equipo"}</span> {ACCION[c.action] ?? c.action} la {SLOT_LABEL[c.slot as KeySlot]?.toLowerCase() ?? c.slot} de {PROVEEDOR[c.provider] ?? c.provider}
                {c.action === "TEST" ? (c.ok ? " (funcionó)" : " (no respondió)") : ""} <span className="text-muted">· {timeAgo(c.at)}</span>
              </p>
            ))}
          </Card>
        </section>
      ) : null}
    </PageContainer>
  );
}
