"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Clock, Plus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Badge, Card, Field, Input, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { PageContainer } from "@/components/layout/page-header";
import { plantillaYaNoDisponible, plantillasAutomaticas } from "@/features/automations/lib/plantillas-automaticas";
import { useContacts, useTags } from "@/features/contacts/hooks/use-contacts";
import { useTemplates } from "@/features/inbox/hooks/use-inbox";
import { fullDate } from "@/lib/format";
import { useEnrollments, useSequence, useSequenceMutations } from "../hooks/use-sequences";
import { SOURCE_LABEL, STATUS_LABEL, STOP_LABEL, esperaTexto, type Sequence, type SequenceStep } from "../types";

const PASO_NUEVO: SequenceStep = { waitDays: 1, text: "", templateName: "", templateLanguage: undefined };
const TECLADO = "space-y-4 max-md:[&_input]:h-11 max-md:[&_input]:text-base max-md:[&_select]:h-11 max-md:[&_select]:text-base max-md:[&_textarea]:text-base";

/** Lo que se ve de un paso en la lista, en una línea. */
const resumen = (s: SequenceStep) => s.text.trim() || "Sin mensaje todavía";
const incompleto = (s: SequenceStep) => !s.text.trim() || !s.templateName;

export function SequenceEditor({ id }: { id: string }) {
  const { data, isPending } = useSequence(id);
  if (id !== "nueva" && isPending) {
    return (
      <PageContainer>
        <Skeleton className="h-60 rounded-2xl" />
      </PageContainer>
    );
  }
  return <Editor key={data?.id ?? "nueva"} id={id} data={data} />;
}

function Editor({ id, data }: { id: string; data?: Sequence }) {
  const router = useRouter();
  const nueva = id === "nueva";
  const { create, update, remove } = useSequenceMutations();
  const { data: tags } = useTags();
  const { data: templates } = useTemplates();

  const [name, setName] = useState(data?.name ?? "");
  const [steps, setSteps] = useState<SequenceStep[]>(data?.steps ?? [{ ...PASO_NUEVO, waitDays: 0 }]);
  const [tagId, setTagId] = useState(data?.tagId ?? "");
  const [editando, setEditando] = useState<number | null>(null);
  const [inscribiendo, setInscribiendo] = useState(false);

  const paso = editando !== null ? steps[editando] : undefined;
  const plantillas = plantillasAutomaticas(templates);
  const patchPaso = (patch: Partial<SequenceStep>) => setSteps((all) => all.map((s, i) => (i === editando ? { ...s, ...patch } : s)));
  const faltante = !name.trim() ? "Ponle un nombre" : steps.some(incompleto) ? "Cada paso necesita su mensaje y su plantilla de respaldo" : null;

  async function guardar() {
    if (faltante) return toast.error(faltante);
    const body = { name: name.trim(), steps, tagId: tagId || null };
    if (nueva) {
      create.mutate(body, { onSuccess: (s) => { toast.success("Secuencia creada, apagada"); router.replace(`/secuencias/${s.id}`); } });
    } else {
      update.mutate({ id, ...body }, { onSuccess: () => toast.success("Guardada") });
    }
  }

  return (
    <PageContainer className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="lg" asChild>
          <Link href="/secuencias" aria-label="Volver a las secuencias">
            <ArrowLeft /> Secuencias
          </Link>
        </Button>
        {data ? <Badge tone={data.isActive ? "success" : "neutral"}>{data.isActive ? "Encendida" : "Apagada"}</Badge> : null}
      </div>

      <Card className="space-y-4 p-4">
        <Field label="Nombre">
          <Input className="max-md:h-11 max-md:text-base" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Seguimiento a cotizaciones" maxLength={80} />
        </Field>
        <Field label="Etiqueta que la inicia" hint="Opcional. Quien reciba esta etiqueta después de encender la secuencia entra sola, también si se etiqueta en lote o al importar.">
          <Select className="max-md:h-11 max-md:text-base" value={tagId} onChange={(e) => setTagId(e.target.value)}>
            <option value="">Ninguna: se inscribe a mano o desde un flujo</option>
            {tags?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
      </Card>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-bold">Pasos</h2>
        <ol aria-label="Pasos de la secuencia" className="space-y-2">
          {steps.map((s, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => setEditando(i)}
                className="flex min-h-14 w-full flex-col items-start gap-1 rounded-2xl border border-border bg-surface p-3 text-left shadow-card hover:bg-surface-2"
              >
                <span className="flex w-full flex-wrap items-center gap-2 text-[13px] text-muted">
                  <span className="font-semibold text-foreground">Paso {i + 1}</span>
                  <Clock className="size-3.5" aria-hidden /> {esperaTexto(s.waitDays, i === 0)}
                  {incompleto(s) ? <Badge tone="warning">Falta completar</Badge> : null}
                </span>
                <span className="break-words text-sm">{resumen(s)}</span>
                {s.templateName ? <span className="break-words text-xs text-muted">Después de 24 h sin hablar: plantilla «{s.templateName}»</span> : null}
              </button>
            </li>
          ))}
        </ol>
        <Button variant="secondary" size="lg" className="w-full md:w-auto" disabled={steps.length >= 20} onClick={() => { setSteps([...steps, { ...PASO_NUEVO }]); setEditando(steps.length); }}>
          <Plus /> Agregar paso
        </Button>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-2 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <Button variant="primary" size="lg" className="flex-1 md:flex-none" loading={create.isPending || update.isPending} onClick={guardar}>
          Guardar
        </Button>
        {data ? (
          <Button size="lg" variant="secondary" onClick={() => (faltante ? toast.error(faltante) : update.mutate({ id, isActive: !data.isActive }))}>
            {data.isActive ? "Apagar" : "Encender"}
          </Button>
        ) : null}
      </div>

      {data ? (
        <>
          <EnrollmentsList sequence={data} onEnroll={() => setInscribiendo(true)} />
          <Button variant="ghost" size="lg" className="text-danger" onClick={() => { if (window.confirm("¿Eliminar la secuencia? Las personas que están dentro dejan de recibirla.")) remove.mutate(id, { onSuccess: () => router.push("/secuencias") }); }}>
            <Trash2 /> Eliminar secuencia
          </Button>
        </>
      ) : null}

      <HojaInferior
        open={paso !== undefined}
        onOpenChange={(v) => !v && setEditando(null)}
        title={editando !== null ? `Paso ${editando + 1}` : "Paso"}
        footer={
          <Button variant="primary" size="lg" className="w-full" onClick={() => setEditando(null)}>
            Listo
          </Button>
        }
      >
        {paso ? (
          <div className={TECLADO}>
            <Field label={editando === 0 ? "Días de espera antes de enviarlo" : "Días de espera después del paso anterior"} hint="0 = enseguida. Máximo 30.">
              <Input type="number" inputMode="numeric" min={0} max={30} value={paso.waitDays} onChange={(e) => patchPaso({ waitDays: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })} />
            </Field>
            <Field label="Mensaje" hint="Sale si el contacto escribió hace menos de 24 horas.">
              <Textarea rows={4} maxLength={1024} value={paso.text} onChange={(e) => patchPaso({ text: e.target.value })} />
            </Field>
            <Field label="Plantilla de respaldo" hint="Sale si pasaron más de 24 horas. Debe estar aprobada y tener como mucho un dato (el nombre).">
              <Select
                value={paso.templateName ? `${paso.templateName}|${paso.templateLanguage ?? ""}` : ""}
                onChange={(e) => {
                  const [templateName = "", templateLanguage] = e.target.value.split("|");
                  patchPaso({ templateName, templateLanguage: templateLanguage || undefined });
                }}
              >
                <option value="">Elige una plantilla</option>
                {plantillaYaNoDisponible({ templateName: paso.templateName, templateLanguage: paso.templateLanguage ?? undefined }, templates) ? (
                  <option value={`${paso.templateName}|${paso.templateLanguage ?? ""}`}>
                    {paso.templateName} (ya no disponible)
                  </option>
                ) : null}
                {plantillas.map((t) => (
                  <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                    {t.name} · {t.language}
                  </option>
                ))}
              </Select>
            </Field>
            {steps.length > 1 ? (
              <Button variant="ghost" size="lg" className="w-full text-danger" onClick={() => { setSteps(steps.filter((_, i) => i !== editando)); setEditando(null); }}>
                <Trash2 /> Quitar paso
              </Button>
            ) : null}
          </div>
        ) : null}
      </HojaInferior>

      {data ? <EnrollSheet sequence={data} open={inscribiendo} onOpenChange={setInscribiendo} /> : null}
    </PageContainer>
  );
}

function EnrollmentsList({ sequence, onEnroll }: { sequence: Sequence; onEnroll: () => void }) {
  const { data } = useEnrollments(sequence.id);
  const { stop } = useSequenceMutations();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Contactos en la secuencia</h2>
        <Button size="lg" variant="secondary" onClick={onEnroll}>
          <UserPlus /> Inscribir contactos
        </Button>
      </div>
      {data?.length ? (
        <ul aria-label="Contactos en la secuencia" className="space-y-2">
          {data.map((e) => (
            <li key={e.id}>
              <Card className="flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-0 flex-1 basis-44">
                  <p className="break-words text-sm font-medium">{e.personName ?? "Contacto"}</p>
                  <p className="text-xs text-muted">
                    {SOURCE_LABEL[e.source]} · {e.status === "ACTIVE" ? `paso ${e.stepIndex + 1} de ${sequence.steps.length}, próximo envío ${fullDate(e.nextRunAt)}` : e.stopReason ? STOP_LABEL[e.stopReason] : e.lastError ?? STATUS_LABEL[e.status]}
                  </p>
                </div>
                <Badge tone={e.status === "ACTIVE" ? "brand" : e.status === "COMPLETED" ? "success" : e.status === "FAILED" ? "danger" : "neutral"}>{STATUS_LABEL[e.status]}</Badge>
                {e.status === "ACTIVE" ? (
                  <Button size="lg" variant="ghost" loading={stop.isPending && stop.variables?.enrollmentId === e.id} onClick={() => stop.mutate({ id: sequence.id, enrollmentId: e.id })}>
                    Sacar
                  </Button>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Todavía no hay nadie. Inscribe contactos a mano, ponles la etiqueta o usa el paso «Iniciar secuencia» en un flujo.</p>
      )}
    </div>
  );
}

function EnrollSheet({ sequence, open, onOpenChange }: { sequence: Sequence; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [search, setSearch] = useState("");
  const [elegidos, setElegidos] = useState<Record<string, string>>({});
  const { enroll } = useSequenceMutations();
  const { data } = useContacts({ search, take: 30 });
  const items = data?.pages.flatMap((p) => p.items) ?? [];
  const ids = Object.keys(elegidos);

  function inscribir() {
    enroll.mutate(
      { id: sequence.id, personIds: ids },
      {
        onSuccess: (r) => {
          const fuera = r.skipped.optedOut + r.skipped.blocked + r.skipped.alreadyIn + r.skipped.notFound;
          toast.success(`${r.enrolled} ${r.enrolled === 1 ? "inscrito" : "inscritos"}${fuera ? ` · ${fuera} no entraron (ya estaban, pidieron no recibir más o están bloqueados)` : ""}`);
          setElegidos({});
          onOpenChange(false);
        },
      },
    );
  }

  return (
    <HojaInferior
      open={open}
      onOpenChange={onOpenChange}
      title="Inscribir contactos"
      footer={
        <Button variant="primary" size="lg" className="w-full" disabled={!ids.length || !sequence.isActive} loading={enroll.isPending} onClick={inscribir}>
          {sequence.isActive ? `Inscribir ${ids.length || ""}`.trim() : "Enciende la secuencia primero"}
        </Button>
      }
    >
      <div className={TECLADO}>
        <Input type="search" inputMode="search" aria-label="Buscar contacto" placeholder="Buscar por nombre o teléfono" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ul aria-label="Contactos" className="space-y-1">
          {items.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-surface-2">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={c.id in elegidos}
                  onChange={(e) => setElegidos((prev) => { const n = { ...prev }; if (e.target.checked) n[c.id] = c.name ?? ""; else delete n[c.id]; return n; })}
                />
                <span className="min-w-0 break-words text-sm">{c.name ?? c.identifiers[0]?.value ?? "Sin nombre"}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </HojaInferior>
  );
}
