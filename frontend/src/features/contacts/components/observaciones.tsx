"use client";

import { Fragment, useMemo, useState } from "react";
import { Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Card, CardHeader, Textarea } from "@/components/ui/primitives";
import { useMembers, useMemberMap } from "@/features/team";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useContactMutations } from "../hooks/use-contacts";
import type { Person } from "../types";

type Miembro = { userId: string; name: string; avatarUrl: string | null };

/** Resalta los `@Nombre` de personas del equipo dentro del texto de una observación. */
function conMenciones(texto: string, nombres: string[]) {
  if (!nombres.length) return texto;
  const re = new RegExp(`(@(?:${[...nombres].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
  return texto.split(re).map((trozo, i) =>
    i % 2 === 1 ? (
      <span key={i} className="rounded bg-brand/10 px-1 font-medium text-brand">
        {trozo}
      </span>
    ) : (
      <Fragment key={i}>{trozo}</Fragment>
    ),
  );
}

/**
 * «Observaciones»: lo que el equipo quiere dejar escrito sobre este cliente. Al escribir `@` se elige a alguien del equipo y,
 * al guardar, le llega un aviso. La observación más importante se puede fijar y queda arriba de las demás.
 */
export function Observaciones({ person, puedeEditar }: { person: Person; puedeEditar: boolean }) {
  const m = useContactMutations(person.id);
  const miembros = useMemberMap();
  const { data } = useMembers();
  const equipo: Miembro[] = useMemo(() => (data?.members ?? []).filter((x) => x.isActive && x.role !== "VIEWER"), [data]);
  const [texto, setTexto] = useState("");
  const [elegidos, setElegidos] = useState<Miembro[]>([]);
  const [consulta, setConsulta] = useState<string | null>(null); // lo escrito después de la @ que se está completando

  // La mención en curso: una «@» al inicio o tras un espacio, seguida de letras, al final del texto.
  const detectar = (valor: string) => {
    const hit = /(?:^|\s)@([^\s@]{0,30})$/.exec(valor);
    setConsulta(hit ? hit[1] : null);
  };
  const sugeridos = consulta === null ? [] : equipo.filter((e) => e.name.toLowerCase().includes(consulta.toLowerCase())).slice(0, 5);

  const elegir = (e: Miembro) => {
    setTexto((t) => t.replace(/@[^\s@]{0,30}$/, `@${e.name} `));
    setElegidos((l) => (l.some((x) => x.userId === e.userId) ? l : [...l, e]));
    setConsulta(null);
  };
  // Solo se avisa a quien sigue mencionado en el texto final.
  const mencionados = elegidos.filter((e) => texto.includes(`@${e.name}`));
  const guardar = () =>
    m.addNote.mutate(
      { body: texto.trim(), mentionIds: mencionados.map((e) => e.userId) },
      {
        onSuccess: () => {
          setTexto("");
          setElegidos([]);
          setConsulta(null);
        },
      },
    );
  const nombres = equipo.map((e) => e.name);

  return (
    <Card>
      <CardHeader title="Observaciones" description="Notas del equipo sobre este cliente" />
      <div className="space-y-4 px-5 pt-3 pb-5">
        {puedeEditar ? (
          <div className="space-y-2">
            <div className="relative">
              <Textarea
                value={texto}
                onChange={(e) => {
                  setTexto(e.target.value);
                  detectar(e.target.value);
                }}
                onKeyDown={(e) => e.key === "Escape" && setConsulta(null)}
                maxLength={4000}
                rows={3}
                placeholder="Escribe una observación. Usa @ para avisarle a alguien del equipo…"
                aria-label="Nueva observación"
              />
              {sugeridos.length > 0 ? (
                <ul role="listbox" aria-label="Personas del equipo" className="absolute right-0 left-0 z-10 mt-1 overflow-hidden rounded-xl border border-border bg-surface shadow-pop">
                  {sugeridos.map((e) => (
                    <li key={e.userId}>
                      <button type="button" role="option" aria-selected={false} onMouseDown={(ev) => ev.preventDefault()} onClick={() => elegir(e)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2">
                        <Avatar name={e.name} src={e.avatarUrl} size={22} />
                        {e.name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={guardar} loading={m.addNote.isPending} disabled={!texto.trim()}>
                Guardar observación
              </Button>
              {mencionados.length > 0 ? <span className="text-[12px] text-muted">Se le avisará a {mencionados.map((e) => e.name).join(", ")}</span> : null}
            </div>
          </div>
        ) : null}

        {person.notes.length === 0 ? (
          <p className="text-sm text-muted">Todavía no hay observaciones.</p>
        ) : (
          <ul className="space-y-3">
            {person.notes.map((n) => {
              const autor = miembros.get(n.authorId);
              return (
                <li key={n.id} className={cn("group flex gap-3 rounded-xl border px-3 py-2.5", n.pinned ? "border-brand/40 bg-brand/5" : "border-border")}>
                  <Avatar name={autor?.name ?? "?"} src={autor?.avatarUrl} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
                      {n.pinned ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-brand">
                          <Pin className="size-3" /> Fijada
                        </span>
                      ) : null}
                      <span className="font-medium text-foreground">{autor?.name ?? "Alguien del equipo"}</span>·<span>{fullDate(n.createdAt)}</span>
                    </p>
                    <p className="mt-0.5 text-[13.5px] break-words whitespace-pre-wrap">{conMenciones(n.body, nombres)}</p>
                  </div>
                  {puedeEditar ? (
                    <div className="flex items-start gap-0.5 self-start opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
                      <button type="button" onClick={() => m.pinNote.mutate({ noteId: n.id, pinned: !n.pinned })} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-brand" aria-label={n.pinned ? "Soltar observación" : "Fijar observación"} title={n.pinned ? "Soltar" : "Fijar arriba"}>
                        {n.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                      </button>
                      <button type="button" onClick={() => m.removeNote.mutate({ noteId: n.id })} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-danger" aria-label="Quitar observación">
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
