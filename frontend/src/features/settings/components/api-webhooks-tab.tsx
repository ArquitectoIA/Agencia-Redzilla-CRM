"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Aviso, Badge, Card, CardHeader, Field, Input, Skeleton } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { fullDate, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PERMISOS_LLAVE, type Entrega, type LlaveApi, type ResultadoPrueba, type Webhook } from "../api/integraciones.service";
import { useEntregas, useEventosWebhook, useIntegracionesMutations, useLlaves, useWebhooks } from "../hooks/use-integraciones";

/** Todo botón de esta pantalla mide al menos 44 px de alto en el celular. */
const TACTIL = "max-md:min-h-11";
/** En el celular los campos abren el teclado a su tamaño y no hacen zoom (16 px). */
const TECLADO = "space-y-4 max-md:[&_input]:h-11 max-md:[&_input]:text-base";

const nombreEvento = (eventos: { type: string; label: string }[] | undefined, tipo: string) => (tipo === "webhook.test" ? "Prueba" : (eventos?.find((e) => e.type === tipo)?.label ?? tipo));

/** Copia un texto y avisa. Un solo toque. */
function BotonCopiar({ texto, etiqueta, className }: { texto: string; etiqueta: string; className?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Button
      variant="secondary"
      className={cn(TACTIL, className)}
      aria-label={etiqueta}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setCopiado(true);
          toast.success("Copiado");
          setTimeout(() => setCopiado(false), 2500);
        } catch {
          toast.error("No se pudo copiar. Mantén pulsado el texto para copiarlo.");
        }
      }}
    >
      {copiado ? <Check /> : <Copy />}
      {copiado ? "Copiado" : "Copiar"}
    </Button>
  );
}

/** Lo que se muestra una sola vez (la llave o el secreto): a la vista, seleccionable y con copia de un toque. */
function SecretoUnaVez({ titulo, valor, aviso }: { titulo: string; valor: string; aviso: string }) {
  return (
    <div className="space-y-3">
      <Aviso tone="warning">{aviso}</Aviso>
      <div>
        <p className="mb-1.5 text-[13px] font-medium">{titulo}</p>
        <code data-testid="secreto-unico" className="block rounded-lg border border-border bg-surface-2 p-3 font-mono text-[13px] leading-relaxed break-all select-all">
          {valor}
        </code>
      </div>
      <BotonCopiar texto={valor} etiqueta={`Copiar ${titulo.toLowerCase()}`} className="w-full" />
    </div>
  );
}

function Casillas({ opciones, valor, onChange, nombre }: { opciones: { value: string; label: string; hint?: string }[]; valor: string[]; onChange: (v: string[]) => void; nombre: string }) {
  return (
    <fieldset className="space-y-1">
      <legend className="mb-1.5 text-[13px] font-medium">{nombre}</legend>
      {opciones.map((o) => (
        <label key={o.value} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2 has-[:checked]:border-brand/50 has-[:checked]:bg-brand-soft">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
            checked={valor.includes(o.value)}
            onChange={(e) => onChange(e.target.checked ? [...valor, o.value] : valor.filter((v) => v !== o.value))}
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">{o.label}</span>
            {o.hint ? <span className="block text-xs text-muted">{o.hint}</span> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Confirmar({ abierto, titulo, texto, boton, cargando, onConfirmar, onCerrar }: { abierto: boolean; titulo: string; texto: ReactNode; boton: string; cargando?: boolean; onConfirmar: () => void; onCerrar: () => void }) {
  return (
    <HojaInferior
      open={abierto}
      onOpenChange={(v) => !v && onCerrar()}
      title={titulo}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button variant="danger" size="lg" className="flex-1" loading={cargando} onClick={onConfirmar}>
            {boton}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-muted">{texto}</p>
    </HojaInferior>
  );
}

/* ───────────────────────────── Llaves de API ───────────────────────────── */

function NuevaLlave({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const { crearLlave } = useIntegracionesMutations();
  const [nombre, setNombre] = useState("");
  const [permisos, setPermisos] = useState<string[]>([]);
  // La llave completa solo vive aquí, en pantalla, hasta que se cierra la ventana.
  const [creada, setCreada] = useState<string | null>(null);

  function cerrar() {
    setNombre("");
    setPermisos([]);
    setCreada(null);
    crearLlave.reset();
    onCerrar();
  }

  return (
    <HojaInferior
      open={abierto}
      onOpenChange={(v) => !v && cerrar()}
      title={creada ? "Tu llave está lista" : "Nueva llave de API"}
      description={creada ? undefined : "Una llave deja que otra herramienta lea o escriba en tu cuenta."}
      footer={
        creada ? (
          <Button variant="primary" size="lg" className="w-full" onClick={cerrar}>
            Ya la guardé
          </Button>
        ) : (
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            loading={crearLlave.isPending}
            disabled={!nombre.trim() || !permisos.length}
            onClick={() => crearLlave.mutate({ name: nombre.trim(), scopes: permisos }, { onSuccess: (r) => setCreada(r.key) })}
          >
            Crear llave
          </Button>
        )
      }
    >
      {creada ? (
        <SecretoUnaVez titulo="Llave de API" valor={creada} aviso="Cópiala ahora: por seguridad no se vuelve a mostrar. Si la pierdes, revócala y crea otra." />
      ) : (
        <div className={TECLADO}>
          <Field label="Nombre" hint="Para reconocerla después, por ejemplo «Mi ERP».">
            <Input aria-label="Nombre" value={nombre} maxLength={80} autoComplete="off" enterKeyHint="next" onChange={(e) => setNombre(e.target.value)} placeholder="Mi ERP" />
          </Field>
          <Casillas nombre="Qué puede hacer" opciones={[...PERMISOS_LLAVE]} valor={permisos} onChange={setPermisos} />
          {crearLlave.error ? <Aviso>{crearLlave.error.message}</Aviso> : null}
        </div>
      )}
    </HojaInferior>
  );
}

function FilaLlave({ llave, onRevocar }: { llave: LlaveApi; onRevocar: () => void }) {
  const etiquetas = llave.scopes.map((s) => PERMISOS_LLAVE.find((p) => p.value === s)?.label ?? s);
  return (
    <li className="space-y-2 rounded-xl border border-border p-3" data-testid="fila-llave">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words">{llave.name}</p>
          <p className="font-mono text-xs break-all text-muted">{llave.prefix}…</p>
        </div>
        {llave.revoked ? <Badge tone="neutral">Revocada</Badge> : <Badge tone="success">Activa</Badge>}
      </div>
      <p className="text-[13px] break-words text-muted">{etiquetas.join(" · ")}</p>
      <p className="text-xs text-muted">
        Creada {fullDate(llave.createdAt)} · {llave.lastUsedAt ? `último uso ${timeAgo(llave.lastUsedAt)}` : "sin usar todavía"}
      </p>
      {llave.revoked ? null : (
        <Button variant="secondary" className={cn(TACTIL, "w-full sm:w-auto")} onClick={onRevocar}>
          Revocar
        </Button>
      )}
    </li>
  );
}

function SeccionLlaves() {
  const { data, isLoading, error } = useLlaves();
  const { revocarLlave } = useIntegracionesMutations();
  const [nueva, setNueva] = useState(false);
  const [porRevocar, setPorRevocar] = useState<LlaveApi | null>(null);
  const activas = data?.filter((l) => !l.revoked) ?? [];
  const revocadas = data?.filter((l) => l.revoked) ?? [];

  return (
    <Card>
      <CardHeader
        title="Llaves de API"
        description="Para que otra herramienta se conecte a tu cuenta sin pedirle nada a tu equipo."
        action={
          <Button variant="primary" className={TACTIL} onClick={() => setNueva(true)}>
            <Plus /> Crear llave
          </Button>
        }
      />
      <div className="space-y-3 p-5">
        {error ? <Aviso>{error.message}</Aviso> : null}
        {isLoading ? <Skeleton className="h-24 w-full" /> : null}
        {data && !data.length ? <EmptyState compact title="Aún no tienes llaves" description="Crea una cuando necesites conectar otra herramienta." /> : null}
        {activas.length || revocadas.length ? (
          <ul className="space-y-3">
            {[...activas, ...revocadas].map((l) => (
              <FilaLlave key={l.id} llave={l} onRevocar={() => setPorRevocar(l)} />
            ))}
          </ul>
        ) : null}
      </div>
      <NuevaLlave abierto={nueva} onCerrar={() => setNueva(false)} />
      <Confirmar
        abierto={!!porRevocar}
        titulo="¿Revocar esta llave?"
        texto={
          <>
            La llave «{porRevocar?.name}» dejará de funcionar de inmediato. Las herramientas que la usen perderán el acceso. Esto no se puede deshacer.
          </>
        }
        boton="Revocar llave"
        cargando={revocarLlave.isPending}
        onCerrar={() => setPorRevocar(null)}
        onConfirmar={() => porRevocar && revocarLlave.mutate(porRevocar.id, { onSuccess: () => setPorRevocar(null) })}
      />
    </Card>
  );
}

/* ───────────────────────────── Webhooks ───────────────────────────── */

function NuevoWebhook({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const { crearWebhook } = useIntegracionesMutations();
  const { data: eventos } = useEventosWebhook();
  const [url, setUrl] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [secreto, setSecreto] = useState<string | null>(null);

  function cerrar() {
    setUrl("");
    setDescripcion("");
    setElegidos([]);
    setSecreto(null);
    crearWebhook.reset();
    onCerrar();
  }

  return (
    <HojaInferior
      open={abierto}
      onOpenChange={(v) => !v && cerrar()}
      title={secreto ? "Tu webhook está listo" : "Nuevo webhook"}
      description={secreto ? undefined : "Redzy avisará a esta dirección cuando pase lo que elijas."}
      footer={
        secreto ? (
          <Button variant="primary" size="lg" className="w-full" onClick={cerrar}>
            Ya lo guardé
          </Button>
        ) : (
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            loading={crearWebhook.isPending}
            disabled={!url.trim() || !elegidos.length}
            onClick={() => crearWebhook.mutate({ url: url.trim(), events: elegidos, description: descripcion.trim() || undefined }, { onSuccess: (r) => setSecreto(r.secret) })}
          >
            Crear webhook
          </Button>
        )
      }
    >
      {secreto ? (
        <SecretoUnaVez titulo="Secreto de firma" valor={secreto} aviso="Cópialo ahora: no se vuelve a mostrar. Con él tu herramienta comprueba que el aviso viene de Redzy." />
      ) : (
        <div className={TECLADO}>
          <Field label="Dirección que recibe los avisos" hint="Debe ser pública y empezar por https://. No se aceptan direcciones internas.">
            <Input aria-label="Dirección que recibe los avisos" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="next" value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} placeholder="https://miempresa.co/redzy" />
          </Field>
          <Field label="Nombre (opcional)">
            <Input aria-label="Nombre (opcional)" value={descripcion} maxLength={120} autoComplete="off" enterKeyHint="done" onChange={(e) => setDescripcion(e.target.value)} placeholder="Mi ERP" />
          </Field>
          <Casillas nombre="Cuándo avisar" opciones={(eventos ?? []).map((e) => ({ value: e.type, label: e.label, hint: e.description }))} valor={elegidos} onChange={setElegidos} />
          {crearWebhook.error ? <Aviso>{crearWebhook.error.message}</Aviso> : null}
        </div>
      )}
    </HojaInferior>
  );
}

function ResultadoDePrueba({ r }: { r: ResultadoPrueba }) {
  return r.ok ? (
    <div role="status" className="rounded-xl bg-success/10 px-3 py-2 text-[13px] break-words text-success">Funcionó: tu dirección respondió {r.statusCode} en {r.durationMs} ms.</div>
  ) : (
    <Aviso>No funcionó: {r.error ?? "sin respuesta"}</Aviso>
  );
}

function ListaEntregas({ webhook, onCerrar }: { webhook: Webhook | null; onCerrar: () => void }) {
  const { data, isLoading, error } = useEntregas(webhook?.id ?? null);
  const { data: eventos } = useEventosWebhook();
  return (
    <HojaInferior open={!!webhook} onOpenChange={(v) => !v && onCerrar()} title="Entregas" description={webhook?.description || webhook?.url}>
      {error ? <Aviso>{error.message}</Aviso> : null}
      {isLoading ? <Skeleton className="h-20 w-full" /> : null}
      {data && !data.data.length ? <p className="py-6 text-center text-sm text-muted">Todavía no se ha enviado nada. Usa «Probar» para mandar un aviso de prueba.</p> : null}
      <ul className="space-y-2">
        {data?.data.map((e: Entrega) => (
          <li key={e.id} data-testid="fila-entrega" className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-sm font-medium break-words">{nombreEvento(eventos, e.eventType)}</p>
              <Badge tone={e.success ? "success" : "danger"}>{e.success ? "Entregado" : "Falló"}</Badge>
            </div>
            <p className="mt-1 text-xs break-words text-muted">
              {fullDate(e.createdAt)} · {e.statusCode ? `código ${e.statusCode}` : "sin respuesta"} · {e.durationMs} ms{e.isTest ? " · prueba" : ""}
            </p>
            {e.error ? <p className="mt-1 text-xs break-words text-danger">{e.error}</p> : null}
          </li>
        ))}
      </ul>
    </HojaInferior>
  );
}

function FilaWebhook({ webhook, eventos, onEntregas, onBorrar }: { webhook: Webhook; eventos: { type: string; label: string }[] | undefined; onEntregas: () => void; onBorrar: () => void }) {
  const { probarWebhook, cambiarWebhook } = useIntegracionesMutations();
  const [prueba, setPrueba] = useState<ResultadoPrueba | null>(null);
  return (
    <li className="space-y-3 rounded-xl border border-border p-3" data-testid="fila-webhook">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {webhook.description ? <p className="font-medium break-words">{webhook.description}</p> : null}
          <p className="font-mono text-xs break-all text-muted">{webhook.url}</p>
        </div>
        {webhook.failing ? <Badge tone="danger">Fallando</Badge> : webhook.isActive ? <Badge tone="success">Activo</Badge> : <Badge tone="neutral">Apagado</Badge>}
      </div>
      {webhook.failing ? (
        <Aviso>
          Este webhook falló {webhook.consecutiveFailures} veces seguidas {webhook.failingSince ? `desde ${timeAgo(webhook.failingSince)}` : ""}. Revisa que tu dirección esté funcionando y vuelve a encenderlo.
        </Aviso>
      ) : null}
      <p className="text-[13px] break-words text-muted">{webhook.events.map((t) => nombreEvento(eventos, t)).join(" · ")}</p>
      <p className="text-xs text-muted">{webhook.lastDelivery ? `Último aviso ${timeAgo(webhook.lastDelivery.at)}: ${webhook.lastDelivery.success ? "entregado" : "falló"}` : "Aún sin avisos"}</p>
      {prueba ? <ResultadoDePrueba r={prueba} /> : null}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button variant="secondary" className={TACTIL} loading={probarWebhook.isPending} onClick={() => probarWebhook.mutate(webhook.id, { onSuccess: setPrueba })}>
          <Send /> Probar
        </Button>
        <Button variant="secondary" className={TACTIL} onClick={onEntregas}>
          Ver entregas
        </Button>
        <Button
          variant="secondary"
          className={TACTIL}
          loading={cambiarWebhook.isPending}
          onClick={() => cambiarWebhook.mutate({ id: webhook.id, data: { isActive: !webhook.isActive } })}
        >
          {webhook.isActive ? "Apagar" : "Encender"}
        </Button>
        <Button variant="secondary" className={cn(TACTIL, "text-danger")} onClick={onBorrar}>
          Borrar
        </Button>
      </div>
    </li>
  );
}

function SeccionWebhooks() {
  const { data, isLoading, error } = useWebhooks();
  const { data: eventos } = useEventosWebhook();
  const { borrarWebhook } = useIntegracionesMutations();
  const [nuevo, setNuevo] = useState(false);
  const [verEntregas, setVerEntregas] = useState<Webhook | null>(null);
  const [porBorrar, setPorBorrar] = useState<Webhook | null>(null);

  return (
    <Card>
      <CardHeader
        title="Webhooks"
        description="Avisos automáticos a otra herramienta cuando algo pasa en Redzy."
        action={
          <Button variant="primary" className={TACTIL} onClick={() => setNuevo(true)}>
            <Plus /> Crear webhook
          </Button>
        }
      />
      <div className="space-y-3 p-5">
        {error ? <Aviso>{error.message}</Aviso> : null}
        {isLoading ? <Skeleton className="h-24 w-full" /> : null}
        {data && !data.length ? <EmptyState compact title="Aún no tienes webhooks" description="Crea uno para que tu otra herramienta se entere al instante de lo que pasa." /> : null}
        {data?.length ? (
          <ul className="space-y-3">
            {data.map((w) => (
              <FilaWebhook key={w.id} webhook={w} eventos={eventos} onEntregas={() => setVerEntregas(w)} onBorrar={() => setPorBorrar(w)} />
            ))}
          </ul>
        ) : null}
      </div>
      <NuevoWebhook abierto={nuevo} onCerrar={() => setNuevo(false)} />
      <ListaEntregas webhook={verEntregas} onCerrar={() => setVerEntregas(null)} />
      <Confirmar
        abierto={!!porBorrar}
        titulo="¿Borrar este webhook?"
        texto="Dejará de recibir avisos y se borra también su registro de entregas. Esto no se puede deshacer."
        boton="Borrar webhook"
        cargando={borrarWebhook.isPending}
        onCerrar={() => setPorBorrar(null)}
        onConfirmar={() => porBorrar && borrarWebhook.mutate(porBorrar.id, { onSuccess: () => setPorBorrar(null) })}
      />
    </Card>
  );
}

/** Pestaña «API y webhooks» de Ajustes (solo propietario y administrador). */
export function ApiWebhooksTab() {
  return (
    <div className="space-y-6">
      <SeccionLlaves />
      <SeccionWebhooks />
    </div>
  );
}
