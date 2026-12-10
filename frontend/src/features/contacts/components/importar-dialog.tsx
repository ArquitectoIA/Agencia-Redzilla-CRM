"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Field, Select } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { toast } from "sonner";
import { useMembers } from "@/features/team";
import { contactsService } from "../api/contacts.service";
import { useTags } from "../hooks/use-contacts";
import { descargarArchivo } from "../descargar-archivo";
import { LineaCarga } from "./linea-carga";
import { OrigenCarga } from "./origen-carga";
import { RevisionCarga } from "./revision-carga";
import { IMPORT_FIELD_LABEL, type PersonSource, type ImportMapping, type ImportPreview, type ImportSummary } from "../types";

const CAMPOS: (keyof ImportMapping)[] = ["phone", "name", "email", "city", "tags"];
const AYUDA: Record<keyof ImportMapping, string> = {
  phone: "Obligatorio. Identifica a la persona: si ya existe, no se duplica.",
  name: "Solo se usa en los contactos nuevos.",
  email: "Se agrega al contacto si el correo no es de otra persona.",
  city: "No cambia la ciudad de quien ya la tiene.",
  tags: "Varias separadas por coma o punto y coma. Se crean las que no existan (hasta 20).",
};
const MOTIVO = { NO_PHONE: "Sin teléfono", DUPLICATE: "Repetido en el archivo", NOT_LOADED: "Teléfono no válido o contacto de otra persona" } as const;
const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);

/** Un CSV de ejemplo (separado por punto y coma, con BOM) para que Excel lo abra bien y la persona vea el formato. */
async function descargarPlantilla() {
  try {
    const { blob, filename } = await contactsService.plantilla();
    descargarArchivo(blob, filename ?? "plantilla-contactos.xlsx");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "No se pudo bajar la plantilla");
  }
}

/**
 * Importar contactos desde un archivo (.xlsx o .csv) en tres pasos: elegir el archivo, decir qué columna es cada dato (con una
 * muestra a la vista) y ver el resultado. Todos los contactos de la carga quedan con una etiqueta para encontrarlos después.
 */
export function ImportarDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const { data: etiquetas } = useTags();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<ImportPreview | null>(null);
  const [mapa, setMapa] = useState<ImportMapping | null>(null);
  const [tagId, setTagId] = useState("");
  const [origen, setOrigen] = useState<PersonSource>("IMPORT");
  const [asesorId, setAsesorId] = useState("");
  const [lineaId, setLineaId] = useState("");
  const { data: equipo } = useMembers();
  const asesores = (equipo?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const [resultado, setResultado] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);

  const leer = useMutation({
    mutationFn: (f: File) => contactsService.previsualizarArchivo(f),
    onSuccess: (p) => {
      setVista(p);
      setMapa(p.suggested);
      setError(null);
    },
    onError: (e) => {
      setArchivo(null);
      setError(e.message);
    },
  });
  const importar = useMutation({
    mutationFn: () => contactsService.importar(archivo!, { mapping: mapa!, tagId: tagId || undefined, origin: origen !== "IMPORT" ? origen : undefined, ownerId: asesorId || undefined, channelId: lineaId || undefined }),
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
    setTagId("");
    setAsesorId("");
    setLineaId("");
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
  const usadas = mapa ? CAMPOS.flatMap((c) => (mapa[c] === null ? [] : [mapa[c] as number])) : [];
  const repetida = new Set(usadas).size !== usadas.length;
  const sinTelefono = !mapa || mapa.phone === null;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (ocupado) return;
        if (!v) reiniciar();
        onOpenChange(v);
      }}
      title="Importar contactos"
      description={resultado ? "Resultado de la carga." : "Sube un archivo de Excel (.xlsx) o CSV con tus contactos."}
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
            <Button variant="ghost" onClick={reiniciar} disabled={ocupado}>
              Cambiar archivo
            </Button>
            <Button variant="primary" onClick={() => importar.mutate()} loading={importar.isPending} disabled={sinTelefono || repetida}>
              Importar {entero(vista.rowCount)} {vista.rowCount === 1 ? "fila" : "filas"}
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
              className={`flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${arrastrando ? "border-brand bg-brand/5" : "border-border"}`}
            >
              <FileSpreadsheet className="size-9 text-muted" aria-hidden />
              <p className="text-sm">{leer.isPending ? `Leyendo ${archivo?.name}…` : "Arrastra aquí tu archivo o elígelo desde tu equipo"}</p>
              <input ref={entrada} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => elegir(e.target.files?.[0])} aria-label="Archivo de contactos" />
              <Button variant="secondary" onClick={() => entrada.current?.click()} loading={leer.isPending}>
                <Upload /> Elegir archivo
              </Button>
              <p className="text-[12.5px] text-muted">Hasta 5 MB y 5 000 filas. La primera fila debe tener los títulos de las columnas.</p>
            </div>
            <Button variant="link" size="sm" onClick={descargarPlantilla}>
              <Download /> Descargar plantilla de Excel
            </Button>
          </>
        ) : null}

        {vista && mapa && !resultado ? (
          <>
            <p className="text-sm">
              <strong>{archivo?.name}</strong> · {entero(vista.rowCount)} {vista.rowCount === 1 ? "fila" : "filas"}. Dinos qué columna es cada dato:
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {CAMPOS.map((campo) => (
                <Field key={campo} label={IMPORT_FIELD_LABEL[campo] + (campo === "phone" ? " *" : "")} hint={AYUDA[campo]}>
                  <Select value={mapa[campo] === null ? "" : String(mapa[campo])} onChange={(e) => setMapa({ ...mapa, [campo]: e.target.value === "" ? null : Number(e.target.value) })}>
                    <option value="">{campo === "phone" ? "Elige la columna…" : "No importar"}</option>
                    {vista.columns.map((titulo, i) => (
                      <option key={i} value={i}>
                        {titulo}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
              <OrigenCarga value={origen} onChange={setOrigen} />
              <LineaCarga value={lineaId} onChange={setLineaId} />
              <Field label="Asignar a un asesor" hint="Los contactos nuevos quedan a su nombre. Los que ya existían conservan su responsable.">
                <Select value={asesorId} onChange={(e) => setAsesorId(e.target.value)}>
                  <option value="">Yo, quien importa</option>
                  {asesores.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Etiqueta para toda la carga" hint="Sirve para encontrar después a quienes entraron juntos.">
                <Select value={tagId} onChange={(e) => setTagId(e.target.value)}>
                  <option value="">Automática (Importación + fecha)</option>
                  {etiquetas?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {repetida ? <Aviso tone="warning">Cada columna solo puede usarse para un dato.</Aviso> : null}
            {!sinTelefono && !repetida && archivo ? <RevisionCarga archivo={archivo} mapa={mapa} /> : null}
            {sinTelefono ? <Aviso tone="warning">Elige cuál columna trae el teléfono: es lo que identifica a cada persona.</Aviso> : null}

            <div tabIndex={0} role="region" aria-label="Muestra del archivo, se desplaza a los lados" className="max-w-full overflow-x-auto rounded-xl border border-border">
              <table className="w-max min-w-full text-left text-[12.5px]">
                <thead className="bg-surface-2">
                  <tr>
                    {vista.columns.map((c, i) => (
                      <th key={i} scope="col" className="max-w-48 px-3 py-2 font-semibold break-words">
                        <bdi>{c}</bdi>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vista.sample.map((fila, i) => (
                    <tr key={i} className="border-t border-border">
                      {vista.columns.map((_, j) => (
                        <td key={j} className="max-w-48 px-3 py-1.5 break-words text-muted">
                          <bdi>{fila[j] ?? ""}</bdi>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {resultado ? (
          <>
            <div className="flex items-start gap-3 rounded-xl bg-success/10 p-4">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold">
                  {entero(resultado.accepted)} {resultado.accepted === 1 ? "contacto cargado" : "contactos cargados"}
                </p>
                <p className="text-muted">
                  {entero(resultado.created)} nuevos · {entero(resultado.existing)} ya existían (conservan su responsable). Quedaron con la etiqueta «{resultado.tag.name}».
                </p>
              </div>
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
