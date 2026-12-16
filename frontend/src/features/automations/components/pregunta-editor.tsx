"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/primitives";
import { PREGUNTA, type NodeData, type QuestionButton } from "../types";

type Pregunta = Extract<NodeData, { kind: "question" }>;

/** Primer id «b1», «b2»… que ningún botón de la pregunta usa todavía. */
export function idDeBotonNuevo(botones: QuestionButton[]): string {
  for (let n = 1; ; n += 1) if (!botones.some((b) => b.id === `b${n}`)) return `b${n}`;
}

/**
 * E2 · Preguntar: lo que se edita de una pregunta con botones. Va igual en el panel del computador y en la hoja inferior del celular
 * (una columna, campos de 44 px). Cada botón es un camino del flujo; «no respondió» siempre existe como otro camino.
 */
export function PreguntaEditor({ data, onChange, onQuitarBoton }: { data: Pregunta; onChange: (patch: Partial<Pregunta>) => void; onQuitarBoton: (id: string) => void }) {
  const titulos = data.buttons.map((b) => b.title.trim().toLowerCase()).filter(Boolean);
  const repetido = new Set(titulos).size !== titulos.length;
  const cambiarBoton = (id: string, title: string) => onChange({ buttons: data.buttons.map((b) => (b.id === id ? { ...b, title } : b)) });

  return (
    <div className="space-y-3">
      <Field label="Pregunta" hint={`${data.text.length} de ${PREGUNTA.maxTexto} letras`}>
        <Textarea aria-label="Pregunta" value={data.text} maxLength={PREGUNTA.maxTexto} rows={3} onChange={(e) => onChange({ text: e.target.value })} placeholder="¿Qué te interesa más?" />
      </Field>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-[13px] font-medium">Botones de respuesta (hasta {PREGUNTA.maxBotones})</legend>
        {data.buttons.map((b, i) => (
          <div key={b.id} className="flex items-center gap-2">
            <Input aria-label={`Botón ${i + 1}`} value={b.title} maxLength={PREGUNTA.maxTitulo} onChange={(e) => cambiarBoton(b.id, e.target.value)} placeholder={`Botón ${i + 1}`} />
            <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-danger" aria-label={`Quitar el botón ${i + 1}`} disabled={data.buttons.length <= 1} onClick={() => onQuitarBoton(b.id)}>
              <Trash2 />
            </Button>
          </div>
        ))}
        {repetido ? (
          <p role="alert" className="text-[12px] text-danger">
            Dos botones dicen lo mismo: WhatsApp no lo permite.
          </p>
        ) : null}
        <p className="text-[12px] text-muted">Cada botón dice hasta {PREGUNTA.maxTitulo} letras y abre su propio camino en el flujo.</p>
        <Button
          type="button"
          variant="secondary"
          className="h-11 w-full"
          disabled={data.buttons.length >= PREGUNTA.maxBotones}
          onClick={() => onChange({ buttons: [...data.buttons, { id: idDeBotonNuevo(data.buttons), title: "" }] })}
        >
          <Plus /> Agregar botón
        </Button>
      </fieldset>

      <Field label="Guardar la respuesta en" hint="El nombre del dato del contacto (en «Datos adicionales» de su ficha). Si no existe, se crea.">
        <Input aria-label="Guardar la respuesta en" value={data.field} maxLength={PREGUNTA.maxCampo} onChange={(e) => onChange({ field: e.target.value })} placeholder="Interés" />
      </Field>

      <Field label="Esperar la respuesta (minutos)" hint="Pasado ese tiempo el flujo sigue por «No respondió». Hasta 1.440 (un día).">
        <Input aria-label="Esperar la respuesta (minutos)" type="number" inputMode="numeric" min={1} max={PREGUNTA.maxMinutos} value={data.timeoutMinutes} onChange={(e) => onChange({ timeoutMinutes: Number(e.target.value) })} />
      </Field>

      <p className="rounded-lg bg-surface-2 px-3 py-2 text-[12px] text-foreground">
        Los botones solo se envían si el cliente escribió en las últimas 24 horas. Si no, o si escribe otra cosa en vez de tocar un botón, el flujo sigue por «No respondió».
      </p>
    </div>
  );
}
