"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Bot, KeyRound, Plus, ShieldAlert, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { useProviders, useSaveProviders, useTestProvider } from "../hooks/use-ai-agent";
import type { AiRole, ChainStepInput, ChainStepView, Provider, ProviderTestResult, ProvidersView } from "../api/ai-agent.service";

import { MAX_LLAVES as MAX_PASOS, mensajeDePrueba } from "./guia-cadena";

/** El proveedor de mentira se llama «mock» por dentro; en pantalla es la IA de prueba. */
/** En celular todo botón mide al menos 44 px (estándar táctil); en computador conserva su tamaño. */
const TACTIL = "max-md:min-h-11 max-md:min-w-11";
const nombreDe = (p: string) => (p === "mock" ? "IA de prueba" : p);

/** Los dos roles de la IA, con la explicación de una línea que ve quien configura. */
export const ROLES: Record<AiRole, { titulo: string; que: string; id: string }> = {
  ATENCION: { titulo: "Atención al cliente", que: "Redzy cuando habla con tus clientes: responde o sugiere la respuesta al asesor.", id: "atencion" },
  INTERNO: { titulo: "Trabajo interno", que: "Redzy cuando trabaja por dentro, sin hablar con clientes: resume, etiqueta, califica y aprende de todas las conversaciones.", id: "interno" },
};

interface Fila {
  /** Identidad estable en pantalla (el id real puede faltar mientras se usa la cadena por defecto) */
  clave: string;
  id: string | null;
  provider: Provider;
  model: string;
  hasOwnKey: boolean;
  keyMask: string | null;
  /** Llave nueva escrita ahora; vacío = no se toca */
  nuevaLlave: string;
  /** El usuario pidió volver a la llave de la plataforma */
  quitarLlave: boolean;
}

const desdeVista = (c: ChainStepView): Fila => ({ clave: c.id ?? `n-${c.position}`, id: c.id, provider: c.provider, model: c.model, hasOwnKey: c.hasOwnKey, keyMask: c.keyMask, nuevaLlave: "", quitarLlave: false });

/**
 * «Proveedores de IA»: la cadena de modelos de la cuenta (de 1 a 3), probados en orden hasta que uno responde. Por defecto
 * son gratuitos; cada cuenta puede cambiar el orden o poner su propia llave. Las llaves guardadas nunca se ven completas.
 */
export function ProveedoresCard({ role }: { role: AiRole }) {
  const { data, isPending } = useProviders(role);
  if (isPending || !data) return <Skeleton className="h-64 rounded-2xl" />;
  // Al guardar, la cadena que vuelve del servidor reinicia el editor con lo ya guardado.
  return <ProveedoresEditor key={`${role}-${data.usesAttentionChain}-${JSON.stringify(data.chain)}`} role={role} data={data} />;
}

function ProveedoresEditor({ role, data }: { role: AiRole; data: ProvidersView }) {
  const guardar = useSaveProviders(role);
  // El trabajo interno sin cadena propia empieza sin filas; «Crear una cadena propia» las abre.
  const [creando, setCreando] = useState(false);
  const probar = useTestProvider();
  const [filas, setFilas] = useState<Fila[]>(() => data.chain.map(desdeVista));
  const [resultados, setResultados] = useState<Record<string, ProviderTestResult>>({});
  const [contador, setContador] = useState(0);

  const catalogo = data.catalog;
  const info = (p: Provider) => catalogo.find((c) => c.provider === p);
  const cambia = (clave: string, parche: Partial<Fila>) => setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, ...parche } : f)));
  const mover = (i: number, d: -1 | 1) =>
    setFilas((fs) => {
      const copia = [...fs];
      [copia[i], copia[i + d]] = [copia[i + d], copia[i]];
      return copia;
    });

  const original = JSON.stringify(data.chain.map((c) => [c.id, c.provider, c.model]));
  const actual = JSON.stringify(filas.map((f) => [f.id, f.provider, f.model]));
  const sucio = original !== actual || filas.some((f) => f.nuevaLlave || f.quitarLlave) || data.isDefault || creando;

  function enviar() {
    const chain: ChainStepInput[] = filas.map((f) => ({
      ...(f.id ? { id: f.id } : {}),
      provider: f.provider,
      model: f.model.trim(),
      ...(f.nuevaLlave ? { apiKey: f.nuevaLlave.trim() } : f.quitarLlave ? { apiKey: null } : {}),
    }));
    guardar.mutate(chain);
  }

  function probarFila(i: number, f: Fila) {
    probar.mutate(
      { provider: f.provider, model: f.model, ...(f.nuevaLlave ? { apiKey: f.nuevaLlave } : {}), ...(f.id ? { stepId: f.id } : {}) },
      { onSuccess: (r) => setResultados((x) => ({ ...x, [i]: r })), onError: (e) => setResultados((x) => ({ ...x, [i]: { ok: false, ms: 0, error: mensajeDePrueba(e) } })) },
    );
  }

  const rol = ROLES[role];

  function crearPropia() {
    const primero = catalogo.find((c) => c.free) ?? catalogo[0];
    setFilas([{ clave: "semilla", id: null, provider: primero.provider, model: primero.models[0] ?? "", hasOwnKey: false, keyMask: null, nuevaLlave: "", quitarLlave: false }]);
    setCreando(true);
  }

  // El trabajo interno sin cadena propia usa la de atención al cliente: se dice y se ofrece crear una propia.
  if (data.usesAttentionChain && !creando) {
    return (
      <Card data-testid={`proveedores-${rol.id}`}>
        <CardHeader title={rol.titulo} description={rol.que} />
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p data-testid="usa-cadena-de-atencion" className="text-sm text-muted">
            Usa la misma cadena de proveedores que la atención al cliente. Crea una propia si quieres otro orden, otros modelos o tu propia llave.
          </p>
          <Button className={TACTIL} size="sm" onClick={crearPropia}>
            <Plus /> Crear una cadena propia
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card data-testid={`proveedores-${rol.id}`}>
      <CardHeader
        title={rol.titulo}
        description={`${rol.que} Se prueban en orden: si el primero falla, responde el siguiente. Por defecto son gratuitos; si quieres, pon tu propia llave o cambia el orden.`}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            {role === "INTERNO" ? (
              <Button className={TACTIL} size="sm" variant="ghost" onClick={() => window.confirm("Se borrará la cadena propia del trabajo interno y las llaves guardadas en ella. ¿Seguir?") && guardar.mutate([])} loading={guardar.isPending} disabled={creando}>
                Usar la cadena de atención al cliente
              </Button>
            ) : null}
            <Button className={TACTIL} variant="primary" size="sm" data-testid="guardar-proveedores" onClick={enviar} disabled={!sucio || filas.length > MAX_PASOS || filas.some((f) => !f.model.trim())} loading={guardar.isPending}>
              Guardar proveedores
            </Button>
          </div>
        }
      />
      <div className="space-y-3 p-5">
        {data.noAiAvailable ? (
          <p data-testid="sin-ia-disponible" role="alert" className="flex items-start gap-2 break-words rounded-lg bg-warning/10 px-3 py-2 text-sm text-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <span className="min-w-0">No hay IA disponible en esta cuenta. Mientras no conectes una, los chats pasan a una persona del equipo. Agrega un proveedor con tu propia llave para que Redzy responda.</span>
          </p>
        ) : null}
        {data.usingTestAi ? (
          <p data-testid="ia-de-prueba" className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            Esta cuenta usa una IA de prueba: responde con frases simples y no entiende de verdad. Agrega un proveedor real para que Redzy sirva.
          </p>
        ) : null}
        {filas.map((f, i) => {
          const entrada = info(f.provider);
          const gratuito = !f.hasOwnKey && !f.nuevaLlave && !!entrada?.free;
          const usaDatos = !!entrada?.mayUseData;
          const conLlavePropia = f.hasOwnKey || !!f.nuevaLlave;
          const resultado = resultados[i];
          return (
            <div key={f.clave} data-testid={`paso-proveedor-${i}`} className="space-y-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Bot className="size-4 text-brand" />
                <p className="font-semibold">{i === 0 ? "Principal" : `Respaldo ${i}`}</p>
                <span className="text-sm text-muted">{entrada?.label ?? nombreDe(f.provider)}</span>
                {gratuito ? <Badge tone="success">Gratuito</Badge> : f.hasOwnKey || f.nuevaLlave ? <Badge tone="brand">Llave propia</Badge> : null}
                <div className="ml-auto flex items-center gap-1">
                  <Button className={TACTIL} size="icon" variant="ghost" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button className={TACTIL} size="icon" variant="ghost" aria-label="Bajar" disabled={i === filas.length - 1} onClick={() => mover(i, 1)}>
                    <ArrowDown />
                  </Button>
                  <Button className={TACTIL} size="icon" variant="ghost" aria-label="Quitar" disabled={filas.length <= 1} onClick={() => setFilas((fs) => fs.filter((x) => x.clave !== f.clave))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Proveedor">
                  <Select
                    value={f.provider}
                    onChange={(e) => {
                      const p = e.target.value as Provider;
                      cambia(f.clave, { provider: p, model: info(p)?.models[0] ?? "", id: null, hasOwnKey: false, keyMask: null, nuevaLlave: "", quitarLlave: false });
                    }}
                  >
                    {catalogo.map((c) => (
                      <option key={c.provider} value={c.provider}>
                        {c.label}
                      </option>
                    ))}
                    {!entrada ? <option value={f.provider}>{nombreDe(f.provider)}</option> : null}
                  </Select>
                </Field>
                <Field label="Modelo">
                  <Input list={`modelos-${f.clave}`} value={f.model} onChange={(e) => cambia(f.clave, { model: e.target.value })} />
                  <datalist id={`modelos-${f.clave}`}>
                    {(entrada?.models ?? []).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </Field>
              </div>
              {f.provider !== "mock" ? (
                <Field label="Llave propia" hint={f.hasOwnKey && !f.quitarLlave ? `Guardada y cifrada: ${f.keyMask}` : "Sin llave propia: se usa la llave gratuita de la plataforma, con un tope diario por cuenta"}>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                      <Input type="password" aria-label="Llave propia" value={f.nuevaLlave} onChange={(e) => cambia(f.clave, { nuevaLlave: e.target.value })} placeholder={f.hasOwnKey ? "Pega una nueva para reemplazarla" : "Pega tu llave (opcional)"} className="pl-9" />
                    </div>
                    {f.hasOwnKey && !f.quitarLlave ? (
                      <Button className={TACTIL} size="sm" variant="ghost" onClick={() => cambia(f.clave, { quitarLlave: true, nuevaLlave: "" })}>
                        Quitar llave
                      </Button>
                    ) : null}
                  </div>
                </Field>
              ) : null}
              {usaDatos ? (
                <p data-testid="aviso-datos" className="flex items-start gap-2 text-[13px] text-warning">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                  {conLlavePropia ? "Si tu llave es del plan gratuito, este proveedor puede usar los mensajes que le enviamos para mejorar sus productos. Con un plan de pago, no." : "El plan gratuito de este proveedor puede usar los mensajes que le enviamos para mejorar sus productos. Para datos sensibles, pon una llave propia de pago."}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button className={TACTIL} size="sm" variant="secondary" onClick={() => probarFila(i, f)} loading={probar.isPending && probar.variables?.model === f.model && probar.variables?.provider === f.provider}>
                  <Zap /> Probar
                </Button>
                {resultado ? (
                  <span data-testid={`resultado-prueba-${i}`} className={resultado.ok ? "text-sm text-success" : "text-sm text-danger"}>
                    {resultado.ok ? `Responde en ${resultado.ms} ms` : `No responde: ${resultado.error ?? "error desconocido"}`}
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
        <Button className={TACTIL}
          size="sm"
          variant="ghost"
          disabled={filas.length >= MAX_PASOS}
          onClick={() => {
            const siguiente = catalogo.find((c) => !filas.some((f) => f.provider === c.provider)) ?? catalogo[0];
            setContador((n) => n + 1);
            setFilas((fs) => [...fs, { clave: `nuevo-${contador}`, id: null, provider: siguiente.provider, model: siguiente.models[0] ?? "", hasOwnKey: false, keyMask: null, nuevaLlave: "", quitarLlave: false }]);
          }}
        >
          <Plus /> Agregar proveedor
        </Button>
        {filas.length >= MAX_PASOS ? <p data-testid="maximo-proveedores" className="text-[13px] text-muted">{filas.length > MAX_PASOS ? `Máximo ${MAX_PASOS} proveedores: quita ${filas.length - MAX_PASOS} para guardar.` : `Máximo ${MAX_PASOS} proveedores.`}</p> : null}
      </div>
    </Card>
  );
}
