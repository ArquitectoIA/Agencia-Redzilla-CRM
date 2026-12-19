"use client";

import { useEffect, useRef, useState } from "react";
import { ListFilter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import type { AnotacionDelEquipo, ConsultaAuditoria } from "@/features/admin-tenants/api/admin.service";
import { useAdminAccounts, useAuditoriaDelEquipo, useFiltrosDeAuditoria } from "@/features/admin-tenants/hooks/use-admin";

type Filtros = Omit<ConsultaAuditoria, "cursor" | "limite">;

const cuando = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Los cuatro filtros (cuenta, persona, tipo de acción y fechas), en una columna: sirven igual en la fila del computador y en la hoja del celular. */
function CamposDeFiltros({ valor, onChange }: { valor: Filtros; onChange: (v: Filtros) => void }) {
  const { data: cuentas } = useAdminAccounts();
  const { data: filtros } = useFiltrosDeAuditoria();
  const poner = (parte: Partial<Filtros>) => onChange({ ...valor, ...parte });
  return (
    <>
      <Field label="Empresa">
        <Select aria-label="Empresa" className="h-11 text-base sm:h-10 sm:text-sm" value={valor.cuentaId ?? ""} onChange={(e) => poner({ cuentaId: e.target.value || undefined })}>
          <option value="">Todas las empresas</option>
          {(cuentas ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Persona del equipo">
        <Select aria-label="Persona del equipo" className="h-11 text-base sm:h-10 sm:text-sm" value={valor.personaId ?? ""} onChange={(e) => poner({ personaId: e.target.value || undefined })}>
          <option value="">Todo el equipo</option>
          {(filtros?.equipo ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Tipo de acción">
        <Select aria-label="Tipo de acción" className="h-11 text-base sm:h-10 sm:text-sm" value={valor.accion ?? ""} onChange={(e) => poner({ accion: e.target.value || undefined })}>
          <option value="">Todas las acciones</option>
          {(filtros?.acciones ?? []).map((a) => (
            <option key={a.codigo} value={a.codigo}>
              {a.etiqueta}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Desde">
        <Input aria-label="Desde" type="date" className="h-11 text-base sm:h-10 sm:text-sm" value={valor.desde ?? ""} max={valor.hasta} onChange={(e) => poner({ desde: e.target.value || undefined })} />
      </Field>
      <Field label="Hasta">
        <Input aria-label="Hasta" type="date" className="h-11 text-base sm:h-10 sm:text-sm" value={valor.hasta ?? ""} min={valor.desde} onChange={(e) => poner({ hasta: e.target.value || undefined })} />
      </Field>
    </>
  );
}

function Tarjeta({ a }: { a: AnotacionDelEquipo }) {
  return (
    <li data-testid="anotacion-del-equipo" className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 break-words text-[15px] font-semibold">{a.etiqueta}</p>
        <time dateTime={a.at} className="text-xs text-muted">
          {cuando(a.at)}
        </time>
      </div>
      <p className="mt-1 break-words text-sm text-muted">
        {a.cuenta ? <span className="font-medium text-foreground">{a.cuenta.name}</span> : <span>Plataforma</span>}
        {" · "}
        {a.persona ? a.persona.name : "Sin autor (anotación antigua)"}
      </p>
      {a.detalle ? <p className="mt-1 break-words text-sm">{a.detalle}</p> : null}
      {a.motivo ? (
        <p className="mt-2 break-words rounded-lg bg-surface-2 px-3 py-2 text-sm">
          <span className="font-medium">Motivo: </span>
          {a.motivo}
        </p>
      ) : null}
    </li>
  );
}

/**
 * G3 · Administrador → «Auditoría»: lo que el equipo de Redzy hizo sobre cada cuenta, por empresa, por persona, por tipo y por fecha.
 * En celular son tarjetas y los filtros suben en una hoja desde abajo; carga más al bajar. Es del panel interno: el dueño de la cuenta no lo ve.
 */
export function AuditoriaAdminPage() {
  const [filtros, setFiltros] = useState<Filtros>({});
  const [borrador, setBorrador] = useState<Filtros>({});
  const [hoja, setHoja] = useState(false);
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useAuditoriaDelEquipo(filtros);
  const items = data?.pages.flatMap((p) => p.items) ?? [];
  const activos = Object.values(filtros).filter(Boolean).length;

  // Al llegar al final de la lista se pide la página siguiente; el botón de abajo sirve igual si el aparato no lo permite.
  const final = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = final.current;
    if (!el || !hasNextPage || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver((e) => e[0]?.isIntersecting && !isFetchingNextPage && void fetchNextPage());
    o.observe(el);
    return () => o.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <PageContainer className="space-y-4">
      <PageHeader title="Auditoría" description="Lo que el equipo de Redzy hizo sobre cada empresa: quién, cuándo y por qué. Solo lo ve el equipo." />

      {/* Computador: los filtros en una fila. Celular: un botón que abre la hoja. */}
      <Card className="hidden grid-cols-5 gap-3 p-4 sm:grid">
        <CamposDeFiltros valor={filtros} onChange={setFiltros} />
      </Card>
      <Button className="h-11 w-full sm:hidden" onClick={() => { setBorrador(filtros); setHoja(true); }}>
        <ListFilter /> Filtros{activos ? ` (${activos})` : ""}
      </Button>
      <HojaInferior
        open={hoja}
        onOpenChange={setHoja}
        title="Filtros"
        footer={
          <div className="flex gap-2">
            <Button className="h-11 flex-1" onClick={() => { setBorrador({}); setFiltros({}); setHoja(false); }}>
              Quitar filtros
            </Button>
            <Button variant="primary" className="h-11 flex-1" onClick={() => { setFiltros(borrador); setHoja(false); }}>
              Aplicar
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <CamposDeFiltros valor={borrador} onChange={setBorrador} />
        </div>
      </HojaInferior>

      {isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : isError ? (
        <Card className="p-6 text-sm text-muted">No pudimos cargar la auditoría. Intenta de nuevo.</Card>
      ) : items.length === 0 ? (
        <Card className="p-6 text-sm text-muted" data-testid="auditoria-vacia">
          No hay acciones del equipo con estos filtros.
        </Card>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" aria-label="Acciones del equipo">
          {items.map((a) => (
            <Tarjeta key={a.id} a={a} />
          ))}
        </ul>
      )}

      <div ref={final} />
      {hasNextPage ? (
        <Button className="h-11 w-full sm:w-auto" onClick={() => void fetchNextPage()} loading={isFetchingNextPage}>
          Cargar más
        </Button>
      ) : null}
    </PageContainer>
  );
}
