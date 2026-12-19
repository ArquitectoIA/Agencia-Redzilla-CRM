"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bot, ChevronRight, Cog, Filter, Sparkles, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Aviso, Badge, Card, CardHeader, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { useMembers } from "@/features/team";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AccionAuditada, FiltrosAuditoria, QuienActuo } from "../api/audit.service";
import { useAuditoria, useTiposAuditoria } from "../hooks/use-audit";

/** Todo control táctil mide al menos 44 px de alto en el celular, y los campos no hacen zoom (16 px). */
const CAMPO = "max-md:min-h-11 max-md:text-base";

const QUIEN: { value: QuienActuo; label: string }[] = [
  { value: "USER", label: "Personas" },
  { value: "AI", label: "La IA" },
  { value: "REDZY", label: "Redzy" },
  { value: "AUTOMATION", label: "Automático" },
];
const OBJETO: Record<string, string> = { contacto: "Contacto", venta: "Venta", etapa: "Etapa", embudo: "Embudo", difusión: "Difusión", canal: "Canal", plantilla: "Plantilla", flujo: "Flujo", secuencia: "Secuencia", redzy: "Redzy" };

const hayFiltros = (f: FiltrosAuditoria) => !!(f.actorId || f.kind || f.type || f.desde || f.hasta);
const cuantos = (f: FiltrosAuditoria) => [f.actorId, f.kind, f.type, f.desde, f.hasta].filter(Boolean).length;

/** Los campos del filtro: los mismos en la barra del escritorio y en la hoja del celular. */
function CamposFiltros({ valor, onChange }: { valor: FiltrosAuditoria; onChange: (f: FiltrosAuditoria) => void }) {
  const { data: equipo } = useMembers();
  const { data: tipos } = useTiposAuditoria();
  const set = (parte: Partial<FiltrosAuditoria>) => onChange({ ...valor, ...parte });
  return (
    <>
      <Field label="Persona">
        <Select aria-label="Persona" className={CAMPO} value={valor.actorId ?? ""} onChange={(e) => set({ actorId: e.target.value || undefined })}>
          <option value="">Todas las personas</option>
          {equipo?.members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Quién lo hizo">
        <Select aria-label="Quién lo hizo" className={CAMPO} value={valor.kind ?? ""} onChange={(e) => set({ kind: (e.target.value || undefined) as QuienActuo | undefined })}>
          <option value="">Todos</option>
          {QUIEN.map((q) => (
            <option key={q.value} value={q.value}>
              {q.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Tipo de acción">
        <Select aria-label="Tipo de acción" className={CAMPO} value={valor.type ?? ""} onChange={(e) => set({ type: e.target.value || undefined })}>
          <option value="">Todas</option>
          {tipos?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Desde">
        <Input type="date" aria-label="Desde" className={CAMPO} value={valor.desde ?? ""} max={valor.hasta || undefined} onChange={(e) => set({ desde: e.target.value || undefined })} />
      </Field>
      <Field label="Hasta">
        <Input type="date" aria-label="Hasta" className={CAMPO} value={valor.hasta ?? ""} min={valor.desde || undefined} onChange={(e) => set({ hasta: e.target.value || undefined })} />
      </Field>
    </>
  );
}

/** Quién lo hizo, dicho claro: una persona, la IA, Redzy (y quién lo aprobó) o un proceso automático (y su flujo). */
function Quien({ a }: { a: AccionAuditada }) {
  const { actor, source } = a;
  if (actor.kind === "USER")
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
        <User className="size-4 shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 break-words">{actor.name}</span>
      </span>
    );
  const icono = actor.kind === "AI" ? <Bot className="size-3" aria-hidden /> : actor.kind === "REDZY" ? <Sparkles className="size-3" aria-hidden /> : <Cog className="size-3" aria-hidden />;
  const sub = actor.kind === "REDZY" ? (actor.approvedBy ? `Lo aprobó ${actor.approvedBy}` : null) : source ? `Flujo «${source.name}»` : null;
  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5">
      <Badge tone={actor.kind === "AUTOMATION" ? "neutral" : "brand"}>
        {icono}
        {actor.name}
      </Badge>
      {sub ? <span className="text-[12px] text-muted break-words">{sub}</span> : null}
    </span>
  );
}

function Detalle({ a, onClose }: { a: AccionAuditada | null; onClose: () => void }) {
  return (
    <HojaInferior open={!!a} onOpenChange={(v) => !v && onClose()} title="Detalle de la acción">
      {a ? (
        <div className="space-y-4 text-sm">
          <p className="break-words text-base">
            <strong>{a.actor.kind === "USER" ? a.actor.name : a.actor.name}</strong> {a.text}
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted">Cuándo</dt>
            <dd>{fullDate(a.at)}</dd>
            <dt className="text-muted">Quién</dt>
            <dd className="break-words">{a.actor.kind === "USER" ? a.actor.name : a.actor.kind === "REDZY" ? `Redzy${a.actor.approvedBy ? ` · lo aprobó ${a.actor.approvedBy}` : ""}` : a.actor.name}</dd>
            {a.source ? (
              <>
                <dt className="text-muted">Lo originó</dt>
                <dd className="break-words">Flujo «{a.source.name}»</dd>
              </>
            ) : null}
            <dt className="text-muted">Sobre qué</dt>
            <dd>{OBJETO[a.object.type] ?? "Cuenta"}</dd>
            {a.detail.map((d) => (
              <div key={d.etiqueta} className="contents">
                <dt className="text-muted">{d.etiqueta}</dt>
                <dd className="break-words">{d.valor}</dd>
              </div>
            ))}
          </dl>
          {a.object.type === "contacto" && a.object.id ? (
            <Link href={`/contactos/${a.object.id}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand hover:underline">
              Abrir el contacto <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
        </div>
      ) : null}
    </HojaInferior>
  );
}

/** G2 · «Auditoría» en Ajustes: quién hizo qué y cuándo. Tarjetas en el celular (filtros en una hoja inferior), tabla en el computador. */
export function AuditoriaTab() {
  const [filtros, setFiltros] = useState<FiltrosAuditoria>({});
  const [borrador, setBorrador] = useState<FiltrosAuditoria>({});
  const [hoja, setHoja] = useState(false);
  const [abierta, setAbierta] = useState<AccionAuditada | null>(null);
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage, refetch } = useAuditoria(filtros);
  const items = data?.pages.flatMap((p) => p.items) ?? [];

  // Al bajar hasta el final carga la página siguiente (el botón «Cargar más» hace lo mismo para quien no desplaza).
  const centinela = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = centinela.current;
    if (!el || !hasNextPage || isFetchingNextPage) return;
    const obs = new IntersectionObserver((e) => e[0]?.isIntersecting && fetchNextPage(), { rootMargin: "200px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  return (
    <Card>
      <CardHeader title="Auditoría" description="Quién hizo qué y cuándo en tu cuenta: tu equipo, la IA, Redzy y lo automático. Solo se lee: no se edita ni se borra." />
      <div className="space-y-4 p-4 md:p-5">
        {/* Computador: los filtros a la vista. */}
        <div className="hidden items-end gap-3 md:grid md:grid-cols-3 xl:grid-cols-5" data-testid="filtros-escritorio">
          <CamposFiltros valor={filtros} onChange={setFiltros} />
        </div>
        {/* Celular: un botón y la hoja inferior. */}
        <div className="flex items-center gap-2 md:hidden">
          <Button
            variant="secondary"
            className="min-h-11 flex-1"
            onClick={() => {
              setBorrador(filtros);
              setHoja(true);
            }}
          >
            <Filter className="size-4" aria-hidden />
            Filtros{cuantos(filtros) ? ` (${cuantos(filtros)})` : ""}
          </Button>
          {hayFiltros(filtros) ? (
            <Button variant="ghost" className="min-h-11" onClick={() => setFiltros({})}>
              Quitar filtros
            </Button>
          ) : null}
        </div>
        {hayFiltros(filtros) ? (
          <div className="hidden md:block">
            <Button variant="ghost" size="sm" onClick={() => setFiltros({})}>
              Quitar filtros
            </Button>
          </div>
        ) : null}

        {isError && items.length > 0 ? (
          <Aviso action={<Button size="sm" variant="secondary" onClick={() => fetchNextPage()}>Reintentar</Button>}>No se pudo cargar más. Lo que ya viste sigue aquí.</Aviso>
        ) : null}
        {isError && items.length === 0 ? (
          <Aviso action={<Button size="sm" variant="secondary" onClick={() => refetch()}>Reintentar</Button>}>No se pudo cargar la auditoría.</Aviso>
        ) : isPending ? (
          <div role="status" aria-label="Cargando la auditoría" className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            compact
            title={hayFiltros(filtros) ? "Nada con esos filtros" : "Todavía no hay movimientos"}
            description={hayFiltros(filtros) ? "Prueba con otras fechas o quita algún filtro." : "Aquí aparecerá lo que haga tu equipo, la IA y Redzy."}
          />
        ) : (
          <div>
            <div className="hidden grid-cols-[9rem_14rem_minmax(0,1fr)_7rem] gap-4 border-b border-border px-3 pb-2 text-[12px] font-medium text-muted md:grid" aria-hidden>
              <span>Cuándo</span>
              <span>Quién</span>
              <span>Qué hizo</span>
              <span>Sobre qué</span>
            </div>
            <ul className="space-y-2 md:space-y-0 md:divide-y md:divide-border" data-testid="lista-auditoria">
              {items.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setAbierta(a)}
                    className={cn(
                      "grid w-full min-w-0 gap-1.5 rounded-xl border border-border bg-surface p-3 text-left hover:bg-surface-2 max-md:min-h-11",
                      "md:grid-cols-[9rem_14rem_minmax(0,1fr)_7rem] md:items-start md:gap-4 md:rounded-none md:border-0 md:bg-transparent md:px-3 md:py-2.5",
                    )}
                    aria-label={`${a.actor.name} ${a.text}, ${fullDate(a.at)}. Ver el detalle`}
                  >
                    <span className="text-[12px] text-muted md:pt-0.5 md:text-[13px]">{fullDate(a.at)}</span>
                    <Quien a={a} />
                    <span className="min-w-0 text-sm break-words">{a.text}</span>
                    <span className="text-[12px] text-muted md:pt-0.5 md:text-[13px]">{OBJETO[a.object.type] ?? "Cuenta"}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div ref={centinela} className="h-1" aria-hidden />
            {hasNextPage ? (
              <div className="pt-3">
                <Button variant="secondary" className="w-full max-md:min-h-11" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
                  Cargar más
                </Button>
              </div>
            ) : (
              <p className="pt-3 text-center text-[12px] text-muted">Eso es todo lo que hay.</p>
            )}
          </div>
        )}
      </div>

      <HojaInferior
        open={hoja}
        onOpenChange={setHoja}
        title="Filtros"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="min-h-11" onClick={() => setBorrador({})}>
              Limpiar
            </Button>
            <Button
              variant="primary"
              className="min-h-11 flex-1"
              onClick={() => {
                setFiltros(borrador);
                setHoja(false);
              }}
            >
              Ver resultados
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <CamposFiltros valor={borrador} onChange={setBorrador} />
        </div>
      </HojaInferior>
      <Detalle a={abierta} onClose={() => setAbierta(null)} />
    </Card>
  );
}
