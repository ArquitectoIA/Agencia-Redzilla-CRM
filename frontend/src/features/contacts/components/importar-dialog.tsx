"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Download, FileSpreadsheet, Globe2, Phone, Upload, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Field, Select } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useMembers } from "@/features/team";
import { contactsService } from "../api/contacts.service";
import { useContactStats, useTags } from "../hooks/use-contacts";
import { descargarArchivo } from "../descargar-archivo";
import { LineaCarga } from "./linea-carga";
import { MultiFiltro } from "./multi-filtro";
import { FilaColumna, Pasos, Seccion } from "./dialogo-partes";
import { RevisionCarga } from "./revision-carga";
import { PAISES_TELEFONO, type ImportMapping, type ImportPreview, type ImportSummary } from "../types";

const MOTIVO = { NO_PHONE: "Sin celular", DUPLICATE: "Repetido en el archivo", NOT_LOADED: "Celular no válido o contacto de otra persona" } as const;
const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);
const PASOS = ["Archivo", "Datos", "Listo"] as const;

async function descargarPlantilla() {
  try {
    const { blob, filename } = await contactsService.plantilla();
    descargarArchivo(blob, filename ?? "plantilla-contactos.xlsx");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "No se pudo bajar la plantilla");
  }
}

/**
 * Importar Contactos desde un archivo (.xlsx o .csv) en tres pasos: elegir el archivo, decir de qué columnas salen el nombre y el
 * celular (y a quién, por dónde y con qué etiqueta quedan) y ver el resultado. Los celulares pueden venir con +57, con 57 o sin
 * código; los que no traen código se completan con el país elegido, así que sirve también para bases de otros países.
 */
export function ImportarDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const { data: etiquetas } = useTags();
  const propias = (etiquetas ?? []).filter((t) => !t.systemKey);
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<ImportPreview | null>(null);
  const [mapa, setMapa] = useState<ImportMapping | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [asesorId, setAsesorId] = useState("");
  const [lineaId, setLineaId] = useState("");
  const [pais, setPais] = useState("57");
  // Con más de un canal conectado hay que elegir a cuál van; con uno solo se vinculan a ese sin preguntar.
  const { data: stats } = useContactStats("");
  const canales = stats?.channels ?? [];
  const { data: equipo } = useMembers();
  const asesores = (equipo?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const [resultado, setResultado] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);

  const leer = useMutation({
    mutationFn: (f: File) => contactsService.previsualizarArchivo(f),
    onSuccess: (p) => {
      // Solo Nombre y Celular: el correo y la ciudad no se piden aquí.
      setVista(p);
      setMapa({ phone: p.suggested.phone, name: p.suggested.name, email: null, city: null, tags: null });
      setError(null);
    },
    onError: (e) => {
      setArchivo(null);
      setError(e.message);
    },
  });
  const importar = useMutation({
    mutationFn: () => contactsService.importar(archivo!, { mapping: mapa!, tagIds: tagIds.length ? tagIds : undefined, ownerId: asesorId || null, channelId: canales.length === 1 ? canales[0].id : lineaId || undefined, country: pais }),
    onSuccess: (r) => {
      setResultado(r);
      setError(null);
      qc.invalidateQueries({ queryKey: ["contacts", acc] });
      qc.invalidateQueries({ queryKey: ["tags", acc] });
    },
    onError: (e) => setError(e.message),
  });

  function reiniciar() {
    setArchivo(null);
    setVista(null);
    setMapa(null);
    setTagIds([]);
    setAsesorId("");
    setLineaId("");
    setPais("57");
    setResultado(null);
    setError(null);
  }
  function elegir(f: File | undefined) {
    if (!f) return;
    reiniciar();
    setArchivo(f);
    leer.mutate(f);
  }

  const ocupado = leer.isPending || importar.isPending;
  const repetida = !!mapa && mapa.phone !== null && mapa.phone === mapa.name;
  const falta = !mapa || mapa.phone === null ? "Elige la columna del celular." : repetida ? "Nombre y celular no pueden ser la misma columna." : canales.length > 1 && !lineaId ? "Elige el canal a vincular." : null;
  const paso: 0 | 1 | 2 = resultado ? 2 : vista ? 1 : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (ocupado) return;
        if (!v) reiniciar();
        onOpenChange(v);
      }}
      brand
      icon={<Upload className="size-6" aria-hidden />}
      title="Importar Contactos"
      description={resultado ? "Así quedó tu carga." : vista ? "Dinos de dónde salen los datos y a quién se asignan." : "Sube tu base de datos en Excel o CSV."}
      headerExtra={<Pasos pasos={PASOS} actual={paso} />}
      className="max-w-2xl"
      footer={
        resultado ? (
          <>
            <Button variant="ghost" onClick={reiniciar}>
              Importar otro archivo
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                reiniciar();
                onOpenChange(false);
              }}
            >
              Listo
            </Button>
          </>
        ) : vista ? (
          <>
            {falta ? <p className="mr-auto self-center text-[12.5px] text-muted">{falta}</p> : null}
            <Button variant="ghost" onClick={reiniciar} disabled={ocupado}>
              Cambiar archivo
            </Button>
            <Button variant="primary" onClick={() => importar.mutate()} loading={importar.isPending} disabled={!!falta}>
              Importar {entero(vista.rowCount)} {vista.rowCount === 1 ? "contacto" : "contactos"}
            </Button>
          </>
        ) : null
      }
    >
      <div className="space-y-4">
        {error ? <Aviso>{error}</Aviso> : null}

        {!vista && !resultado ? (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setArrastrando(true);
              }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastrando(false);
                elegir(e.dataTransfer.files[0]);
              }}
              className={cn("flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition", arrastrando ? "border-brand bg-brand/10" : "border-brand/30 bg-brand/[0.03]")}
            >
              <span className="grid size-16 place-items-center rounded-full bg-brand text-white shadow-pop">
                <FileSpreadsheet className="size-8" aria-hidden />
              </span>
              <div>
                <p className="font-display text-lg font-bold">{leer.isPending ? `Leyendo ${archivo?.name}…` : "Arrastra aquí tu base de datos"}</p>
                <p className="text-sm text-muted">o elígela desde tu equipo · Excel (.xlsx) o CSV</p>
              </div>
              <input ref={entrada} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => elegir(e.target.files?.[0])} aria-label="Archivo de contactos" />
              <Button variant="primary" onClick={() => entrada.current?.click()} loading={leer.isPending}>
                <Upload /> Elegir archivo
              </Button>
              <p className="text-[12.5px] text-muted">Hasta 5 MB y 5.000 filas. La primera fila debe tener los títulos de las columnas.</p>
            </div>
            <div className="flex justify-center">
              <Button variant="link" size="sm" onClick={descargarPlantilla}>
                <Download /> Descargar plantilla de Excel
              </Button>
            </div>
          </>
        ) : null}

        {vista && mapa && !resultado ? (
          <>
            <div className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                <FileSpreadsheet className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{archivo?.name}</p>
                <p className="text-[12.5px] text-muted">
                  {entero(vista.rowCount)} {vista.rowCount === 1 ? "fila" : "filas"} · {vista.columns.length} {vista.columns.length === 1 ? "columna" : "columnas"}
                </p>
              </div>
            </div>

            <Seccion titulo="Columnas del archivo">
              <FilaColumna icono={<User className="size-4" />} titulo="Nombre" value={mapa.name} onChange={(v) => setMapa({ ...mapa, name: v })} vista={vista} />
              <p className="-mt-1 text-[12.5px] text-muted">El nombre es opcional: si no lo pones, el contacto toma el nombre que tenga en cada canal cuando escriba.</p>
              <FilaColumna icono={<Phone className="size-4" />} titulo="Celular" obligatorio value={mapa.phone} onChange={(v) => setMapa({ ...mapa, phone: v })} vista={vista} />
              <Field label="País de los celulares sin código" hint="Los que traen + o el código (57, 52…) se respetan tal cual. A los que vienen sin código se les pone el de este país.">
                <div className="relative">
                  <Globe2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand" aria-hidden />
                  <Select value={pais} onChange={(e) => setPais(e.target.value)} className="pl-9">
                    {PAISES_TELEFONO.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} (+{p.code})
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>
              {repetida ? <Aviso tone="warning">Nombre y celular no pueden ser la misma columna.</Aviso> : null}
            </Seccion>

            <Seccion titulo="Importación Datos">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Asesor" hint="Opcional. Sin elegir, los contactos nuevos quedan sin asesor. Los que ya existían conservan su responsable.">
                  <Select value={asesorId} onChange={(e) => setAsesorId(e.target.value)}>
                    <option value="">Sin asesor</option>
                    {asesores.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                {canales.length > 1 ? <LineaCarga value={lineaId} onChange={setLineaId} obligatorio /> : null}
                <Field className={canales.length > 1 ? "sm:col-span-2" : undefined} label="Etiquetas" hint="Opcional. Puedes elegir varias. Sin elegir, se crea «Importación» con la fecha.">
                  <div className="flex flex-wrap items-center gap-2">
                    <MultiFiltro titulo="Etiquetas" buscable opciones={propias.map((t) => ({ value: t.id, label: t.name, color: t.color }))} elegidas={tagIds} onChange={setTagIds} />
                    {tagIds.length === 0 ? <span className="text-[13px] text-muted">Automática (Importación + fecha)</span> : null}
                    {tagIds.map((id) => {
                      const t = propias.find((x) => x.id === id);
                      return t ? (
                        <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 py-1 pr-1 pl-2.5 text-[12.5px] font-medium">
                          <span className="size-2 rounded-full" style={{ background: t.color }} aria-hidden />
                          {t.name}
                          <button type="button" aria-label={`Quitar la etiqueta ${t.name}`} onClick={() => setTagIds(tagIds.filter((x) => x !== id))} className="grid size-4 cursor-pointer place-items-center rounded-full text-muted hover:bg-border hover:text-foreground">
                            <X className="size-3" />
                          </button>
                        </span>
                      ) : null;
                    })}
                  </div>
                </Field>
              </div>
            </Seccion>

            {mapa.phone !== null && !repetida && archivo ? <RevisionCarga archivo={archivo} mapa={mapa} country={pais} /> : null}
          </>
        ) : null}

        {resultado ? (
          <>
            <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
              <span className="grid size-24 place-items-center rounded-full bg-success/10">
                <span className="grid size-16 place-items-center rounded-full bg-success text-white shadow-pop">
                  <Check className="check-dibuja size-9" strokeWidth={3} aria-hidden />
                </span>
              </span>
              <div>
                <p className="font-display text-2xl font-bold">¡Importación exitosa!</p>
                <p className="mt-1 text-sm text-muted">
                  {entero(resultado.accepted)} {resultado.accepted === 1 ? "contacto ya está" : "contactos ya están"} en tu base de datos.
                </p>
              </div>
              <span className="rounded-full bg-brand/10 px-3 py-1 text-[12.5px] font-semibold text-brand">{resultado.tags.length > 1 ? "Etiquetas" : "Etiqueta"}: {resultado.tags.map((t) => t.name).join(", ")}</span>
            </div>
            {resultado.rejectedCount > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-semibold">{entero(resultado.rejectedCount)} no se cargaron</p>
                <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border text-[13px]">
                  {resultado.rejected.map((r) => (
                    <li key={r.row} className="flex justify-between gap-3 px-3 py-1.5">
                      <span className="text-muted">Fila {entero(r.row)}</span>
                      <span>{MOTIVO[r.reason]}</span>
                    </li>
                  ))}
                </ul>
                {resultado.truncated ? <p className="text-[12.5px] text-muted">Se muestran las primeras {entero(resultado.rejected.length)}.</p> : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
