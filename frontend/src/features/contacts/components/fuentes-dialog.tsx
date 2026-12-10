"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Link2, Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Field, Input, Select } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { contactsService } from "../api/contacts.service";
import { useTags } from "../hooks/use-contacts";
import { LineaCarga } from "./linea-carga";
import { OrigenCarga } from "./origen-carga";
import { IMPORT_FIELD_LABEL, SOURCE_INTERVALS, type PersonSource, type ContactSource, type ImportMapping, type ImportPreview } from "../types";

const CAMPOS: (keyof ImportMapping)[] = ["phone", "name", "email", "city", "tags"];
const cuando = (iso: string | null) => (iso ? new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—");

/** Importación automática: una hoja de Google o un enlace que se vuelve a leer sola cada cierto tiempo. */
export function FuentesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const { data: etiquetas } = useTags();
  const { data: fuentes } = useQuery({ queryKey: ["contact-sources", acc], queryFn: contactsService.fuentes, enabled: open && !!acc });
  const [url, setUrl] = useState("");
  const [nombre, setNombre] = useState("");
  const [cada, setCada] = useState(60);
  const [tagId, setTagId] = useState("");
  const [origen, setOrigen] = useState<PersonSource>("IMPORT");
  const [lineaId, setLineaId] = useState("");
  const [vista, setVista] = useState<ImportPreview | null>(null);
  const [mapa, setMapa] = useState<ImportMapping | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["contact-sources", acc] });
    qc.invalidateQueries({ queryKey: ["contacts", acc] });
    qc.invalidateQueries({ queryKey: ["tags", acc] });
  };
  const reiniciar = () => {
    setUrl("");
    setNombre("");
    setVista(null);
    setMapa(null);
    setTagId("");
    setError(null);
  };

  const leer = useMutation({
    mutationFn: () => contactsService.previsualizarFuente(url.trim()),
    onSuccess: (p) => {
      setVista(p);
      setMapa(p.suggested);
      setError(null);
    },
    onError: (e) => setError(e.message),
  });
  const crear = useMutation({
    mutationFn: () => contactsService.crearFuente({ name: nombre.trim(), url: url.trim(), mapping: mapa!, tagId: tagId || undefined, origin: origen !== "IMPORT" ? origen : undefined, channelId: lineaId || undefined, everyMinutes: cada }),
    onSuccess: () => {
      reiniciar();
      refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const editar = useMutation({ mutationFn: (v: { id: string; enabled: boolean }) => contactsService.editarFuente(v.id, { enabled: v.enabled }), onSuccess: refrescar });
  const sincronizar = useMutation({ mutationFn: (id: string) => contactsService.sincronizarFuente(id), onSuccess: refrescar });
  const borrar = useMutation({ mutationFn: (id: string) => contactsService.borrarFuente(id), onSuccess: refrescar });

  const repetida = mapa ? new Set(CAMPOS.flatMap((c) => (mapa[c] === null ? [] : [mapa[c]]))).size !== CAMPOS.filter((c) => mapa[c] !== null).length : false;
  const sinTelefono = !!mapa && mapa.phone === null;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reiniciar();
        onOpenChange(v);
      }}
      title="Importación automática"
      description="Conecta una hoja de Google Sheets o un enlace y traemos los contactos nuevos cada cierto tiempo, sin subir archivos a mano."
      className="max-w-2xl"
    >
      <div className="space-y-5 px-6 pt-2 pb-6">
        {error ? <Aviso>{error}</Aviso> : null}

        {fuentes?.length ? (
          <ul className="space-y-2">
            {fuentes.map((f) => (
              <FuenteFila key={f.id} f={f} ocupado={sincronizar.isPending && sincronizar.variables === f.id} onSync={() => sincronizar.mutate(f.id)} onToggle={() => editar.mutate({ id: f.id, enabled: !f.enabled })} onDelete={() => confirm(`¿Quitar «${f.name}»? Los contactos ya importados se quedan.`) && borrar.mutate(f.id)} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Todavía no hay fuentes conectadas.</p>
        )}

        <div className="space-y-3 rounded-2xl border border-border p-4">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Link2 className="size-4" /> Conectar una fuente nueva
          </p>
          {!vista ? (
            <>
              <Field label="Enlace" hint="Pega el enlace de tu hoja de Google (compartida con «Cualquiera con el enlace») o de un archivo CSV/Excel público.">
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
              </Field>
              <Button variant="secondary" onClick={() => leer.mutate()} loading={leer.isPending} disabled={!url.trim()}>
                Leer enlace
              </Button>
            </>
          ) : mapa ? (
            <>
              <p className="text-sm">Encontramos {vista.rowCount} filas. Dinos qué columna es cada dato:</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {CAMPOS.map((campo) => (
                  <Field key={campo} label={IMPORT_FIELD_LABEL[campo] + (campo === "phone" ? " *" : "")}>
                    <Select value={mapa[campo] === null ? "" : String(mapa[campo])} onChange={(e) => setMapa({ ...mapa, [campo]: e.target.value === "" ? null : Number(e.target.value) })}>
                      <option value="">{campo === "phone" ? "Elige la columna…" : "No importar"}</option>
                      {vista.columns.map((t, i) => (
                        <option key={i} value={i}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ))}
                <Field label="Nombre de la fuente">
                  <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Ej. Formulario de la web" />
                </Field>
                <Field label="Con qué frecuencia">
                  <Select value={String(cada)} onChange={(e) => setCada(Number(e.target.value))}>
                    {SOURCE_INTERVALS.map((i) => (
                      <option key={i.value} value={i.value}>
                        {i.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <OrigenCarga value={origen} onChange={setOrigen} />
                <LineaCarga value={lineaId} onChange={setLineaId} />
                <Field label="Etiqueta" hint="Para encontrar a quienes entran por aquí.">
                  <Select value={tagId} onChange={(e) => setTagId(e.target.value)}>
                    <option value="">Automática («Fuente: nombre»)</option>
                    {etiquetas?.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              {repetida ? <Aviso tone="warning">Cada columna solo puede usarse para un dato.</Aviso> : null}
              {sinTelefono ? <Aviso tone="warning">Elige cuál columna trae el teléfono.</Aviso> : null}
              <div className="flex gap-2">
                <Button variant="ghost" onClick={reiniciar}>
                  Cancelar
                </Button>
                <Button variant="primary" onClick={() => crear.mutate()} loading={crear.isPending} disabled={!nombre.trim() || sinTelefono || repetida}>
                  Conectar y traer contactos ahora
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

function FuenteFila({ f, onSync, onToggle, onDelete, ocupado }: { f: ContactSource; onSync: () => void; onToggle: () => void; onDelete: () => void; ocupado: boolean }) {
  const cadaTxt = SOURCE_INTERVALS.find((i) => i.value === f.everyMinutes)?.label ?? `Cada ${f.everyMinutes} min`;
  return (
    <li className="space-y-1.5 rounded-xl border border-border px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {f.name} <span className="ml-1 text-[11.5px] font-normal text-muted">{f.kind === "GOOGLE_SHEET" ? "Google Sheets" : "Enlace"} · {cadaTxt}</span>
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onSync} loading={ocupado} disabled={!f.enabled} title="Sincronizar ahora">
            <RefreshCw /> Sincronizar
          </Button>
          <Button variant="ghost" size="sm" onClick={onToggle} title={f.enabled ? "Pausar" : "Reanudar"}>
            {f.enabled ? <Pause /> : <Play />}
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete} title="Quitar">
            <Trash2 />
          </Button>
        </div>
      </div>
      {f.lastStatus === "ERROR" ? (
        <p className="flex items-start gap-1.5 text-[12.5px] text-red-600">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {f.lastError}
        </p>
      ) : f.lastStatus === "OK" ? (
        <p className="flex items-center gap-1.5 text-[12.5px] text-muted">
          <CheckCircle2 className="size-3.5 text-emerald-600" /> Última lectura {cuando(f.lastRunAt)}: {f.lastSummary?.created ?? 0} nuevos, {f.lastSummary?.existing ?? 0} ya existían
          {f.lastSummary?.rejectedCount ? `, ${f.lastSummary.rejectedCount} sin importar` : ""}
        </p>
      ) : null}
      <p className="text-[12px] text-muted">{f.enabled ? `Próxima lectura: ${cuando(f.nextRunAt)}` : "En pausa"}</p>
    </li>
  );
}
