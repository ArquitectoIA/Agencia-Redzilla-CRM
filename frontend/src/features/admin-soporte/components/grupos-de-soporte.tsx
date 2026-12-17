"use client";

import { useState } from "react";
import { ExternalLink, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Input, Skeleton } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { esEnlaceDeGrupo, PREFIJO_GRUPO, type GrupoDeSoporte } from "../api/soporte.service";
import { useGruposDeSoporte, useSoporteMutations } from "../hooks/use-soporte-admin";

/** Una cuenta y su grupo: pega el enlace y se marca como creado. En una sola columna, con el teclado de direcciones web. */
function FilaDeGrupo({ grupo }: { grupo: GrupoDeSoporte }) {
  const { guardarEnlace } = useSoporteMutations();
  const creado = grupo.estado === "CREATED";
  const [editando, setEditando] = useState(!creado);
  const [url, setUrl] = useState(grupo.url ?? "");
  const valido = esEnlaceDeGrupo(url);
  const idCampo = `enlace-${grupo.accountId}`;

  return (
    <li data-testid={creado ? "grupo-creado" : "grupo-pendiente"} className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-base font-bold break-words">{grupo.cuenta}</p>
          <p className="text-[13px] break-words text-muted">
            Plan {grupo.plan} · {creado ? `grupo creado ${grupo.creadoEl ? timeAgo(grupo.creadoEl) : ""}` : `pagó ${timeAgo(grupo.pendienteDesde)}`}
          </p>
        </div>
        <Badge tone={creado ? "success" : "warning"}>{creado ? "Creado" : "Pendiente"}</Badge>
      </div>

      {creado && !editando ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild className="min-h-11 flex-1">
            <a href={grupo.url ?? "#"} target="_blank" rel="noopener noreferrer" aria-label={`Abrir el grupo de ${grupo.cuenta}`}>
              <ExternalLink /> Abrir grupo
            </a>
          </Button>
          <Button className="min-h-11 flex-1" aria-label={`Cambiar el enlace de ${grupo.cuenta}`} onClick={() => setEditando(true)}>
            Cambiar enlace
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (valido) guardarEnlace.mutate({ accountId: grupo.accountId, url }, { onSuccess: () => setEditando(false) });
          }}
        >
          <label htmlFor={idCampo} className="text-[13px] font-medium">
            {creado ? "Nuevo enlace del grupo" : "Crea el grupo de WhatsApp y pega aquí su enlace"}
          </label>
          <Input
            id={idCampo}
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="h-11 text-base"
            placeholder={`${PREFIJO_GRUPO}…`}
            aria-label={`Enlace del grupo de ${grupo.cuenta}`}
            aria-invalid={url !== "" && !valido}
            value={url}
            onChange={(e) => setUrl(e.currentTarget.value)}
          />
          {url !== "" && !valido ? <p className="text-[13px] text-danger">Debe empezar por {PREFIJO_GRUPO}</p> : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" variant="primary" className="min-h-11 flex-1" disabled={!valido} loading={guardarEnlace.isPending} aria-label={`Guardar enlace de ${grupo.cuenta}`}>
              Guardar y marcar como creado
            </Button>
            {creado ? (
              <Button type="button" className="min-h-11 sm:flex-none" onClick={() => setEditando(false)}>
                Cancelar
              </Button>
            ) : null}
          </div>
        </form>
      )}
    </li>
  );
}

/** «Soporte» → grupos de WhatsApp: primero los pendientes (los más antiguos arriba) y debajo los que ya se crearon. */
export function GruposDeSoporte() {
  const { data, isLoading, isError } = useGruposDeSoporte();
  const pendientes = (data ?? []).filter((g) => g.estado === "PENDING");
  const creados = (data ?? []).filter((g) => g.estado === "CREATED");

  return (
    <Card>
      <CardHeader title="Grupos de soporte" description="Cuando una cuenta paga por primera vez, aquí aparece su pendiente. Crea el grupo de WhatsApp, pega el enlace y el cliente lo ve en su Ayuda." />
      <div className="space-y-4 px-5 pt-4 pb-5">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <p role="alert" className="text-sm text-danger">
            No se pudieron cargar los grupos. Recarga la página.
          </p>
        ) : (
          <>
            <section aria-labelledby="pendientes-titulo" className="space-y-2">
              <h2 id="pendientes-titulo" className="flex items-center gap-2 text-sm font-semibold">
                <Users className="size-4" aria-hidden /> Pendientes de crear <span className="tabular text-muted">({pendientes.length})</span>
              </h2>
              {pendientes.length === 0 ? <p className="text-[13px] text-muted">No hay grupos por crear. Cuando una cuenta pague por primera vez, aparecerá aquí.</p> : <ul className="grid gap-3 lg:grid-cols-2">{pendientes.map((g) => <FilaDeGrupo key={g.accountId} grupo={g} />)}</ul>}
            </section>
            {creados.length > 0 ? (
              <section aria-labelledby="creados-titulo" className="space-y-2">
                <h2 id="creados-titulo" className="text-sm font-semibold">
                  Ya creados <span className="tabular text-muted">({creados.length})</span>
                </h2>
                <ul className="grid gap-3 lg:grid-cols-2">{creados.map((g) => <FilaDeGrupo key={g.accountId} grupo={g} />)}</ul>
              </section>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}
