"use client";

import type { ReactNode } from "react";
import { ArrowRightLeft, Bot, CreditCard, History, Phone, Pencil, Tag, UserCog, Users } from "lucide-react";
import { Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { useMemberMap } from "@/features/team/hooks/use-team";
import { formatMoney } from "@/lib/format";
import { useChanges } from "../hooks/use-billing";
import { STATUS_LABEL, type PersonChange, type PersonStatus } from "../types";

const HORA = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
const DIA = new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const claveDia = (d: Date) => d.toLocaleDateString("en-CA"); // AAAA-MM-DD en la hora local

const CAMPOS: Record<string, string> = { name: "el nombre", firstName: "el nombre", lastName: "el apellido", city: "la ciudad", gender: "el género", language: "el idioma", summary: "el resumen", customFields: "los datos adicionales", status: "el estado", ownerId: "el responsable", followUp: "el seguimiento", assigneeIds: "los asignados", email: "el correo" };
const texto = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export type Cambio = { icono: ReactNode; texto: string };

/** Lo que pasó, en una frase: «Movió al contacto de Nuevo a Propuesta». `quien` traduce un id de persona del equipo a su nombre. */
export function describir(c: Pick<PersonChange, "action" | "diff">, quien: (id: string) => string): Cambio {
  const d = c.diff ?? {};
  const icon = (n: ReactNode) => n;
  switch (c.action) {
    case "person.updated": {
      const llaves = Object.keys(d).filter((k) => k in CAMPOS && k !== "assigneeIds");
      const partes: string[] = [];
      for (const k of llaves) {
        if (k === "status") partes.push(`cambió el estado a «${STATUS_LABEL[d.status as PersonStatus] ?? texto(d.status)}»`);
        else if (k === "ownerId") partes.push(d.ownerId ? `cambió el responsable a ${quien(texto(d.ownerId))}` : "dejó el contacto sin responsable");
        else if (k === "followUp") partes.push(d.followUp ? "marcó Seguimiento" : "quitó Seguimiento");
        else if (k === "name") partes.push(`cambió el nombre a «${texto(d.name)}»`);
        else if (k === "city") partes.push(d.city ? `cambió la ciudad a «${texto(d.city)}»` : "quitó la ciudad");
        else partes.push(`cambió ${CAMPOS[k]}`);
      }
      if (Array.isArray(d.assigneeIds)) partes.push(d.assigneeIds.length ? `cambió los asignados (${(d.assigneeIds as string[]).map(quien).join(", ")})` : "quitó a todos los asignados");
      const asignacion = "ownerId" in d || Array.isArray(d.assigneeIds);
      return { icono: icon(asignacion ? <UserCog className="size-4" /> : <Pencil className="size-4" />), texto: partes.length ? partes.join(", ") : "Editó datos del contacto" };
    }
    case "person.email.updated":
      return { icono: icon(<Pencil className="size-4" />), texto: d.hasEmail ? "Actualizó el correo" : "Quitó el correo" };
    case "person.tag.added":
      return { icono: icon(<Tag className="size-4" />), texto: `Puso la etiqueta «${texto(d.tag)}»` };
    case "person.tag.removed":
      return { icono: icon(<Tag className="size-4" />), texto: `Quitó la etiqueta «${texto(d.tag)}»` };
    case "opportunity.moved":
      return { icono: icon(<ArrowRightLeft className="size-4" />), texto: `Movió en el embudo: ${texto(d.from)} → ${texto(d.to)}` };
    case "person.call.logged":
      return { icono: icon(<Phone className="size-4" />), texto: "Registró una llamada" };
    case "person.call.updated":
      return { icono: icon(<Phone className="size-4" />), texto: "Completó el registro de una llamada" };
    case "person.call.removed":
      return { icono: icon(<Phone className="size-4" />), texto: "Quitó el registro de una llamada" };
    case "person.plan.created":
      return { icono: icon(<CreditCard className="size-4" />), texto: `Agregó el cobro «${texto(d.name)}» de ${formatMoney(Number(d.amount), texto(d.currency) || "COP")}` };
    case "person.plan.updated":
      return { icono: icon(<CreditCard className="size-4" />), texto: d.active === false ? `Pausó el cobro «${texto(d.name)}»` : d.active === true && Object.keys(d).length <= 3 ? `Reanudó el cobro «${texto(d.name)}»` : `Cambió el cobro «${texto(d.name)}»` };
    case "person.plan.removed":
      return { icono: icon(<CreditCard className="size-4" />), texto: `Quitó el cobro «${texto(d.name)}»` };
    case "person.payment.recorded":
      return { icono: icon(<CreditCard className="size-4" />), texto: `Registró un pago de ${formatMoney(Number(d.amount), texto(d.currency) || "COP")} en «${texto(d.plan)}»` };
    case "person.payment.undone":
      return { icono: icon(<CreditCard className="size-4" />), texto: `Deshizo un pago de ${formatMoney(Number(d.amount), texto(d.currency) || "COP")} en «${texto(d.plan)}»` };
    case "person.merged":
      return { icono: icon(<Users className="size-4" />), texto: "Unió este contacto con otro repetido" };
    default:
      return { icono: icon(<History className="size-4" />), texto: "Hizo otro cambio en la ficha" };
  }
}

/**
 * «Registro de cambios»: quién cambió qué en la ficha del contacto y cuándo, lo más reciente primero y agrupado por día.
 * Lo que no hizo una persona (la IA o el sistema) se dice así.
 */
export function RegistroCambios({ personId, activo }: { personId: string; activo: boolean }) {
  const { data, isPending, isError } = useChanges(personId, activo);
  const miembros = useMemberMap();
  const quien = (id: string) => miembros.get(id)?.name ?? "alguien del equipo";

  if (isPending) return <Skeleton className="h-40 rounded-2xl" />;
  if (isError || !data) return <p className="text-sm text-danger">No se pudo cargar el registro de cambios.</p>;

  const dias: { clave: string; fecha: Date; items: PersonChange[] }[] = [];
  for (const c of data) {
    const f = new Date(c.at);
    const clave = claveDia(f);
    const grupo = dias.find((g) => g.clave === clave);
    if (grupo) grupo.items.push(c);
    else dias.push({ clave, fecha: f, items: [c] });
  }

  return (
    <Card>
      <CardHeader title="Registro de cambios" description="Quién cambió qué en esta ficha y cuándo" />
      {data.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-6 text-sm text-muted">
          <History className="size-4" aria-hidden /> Todavía no hay cambios anotados en esta ficha.
        </p>
      ) : (
        <div className="space-y-5 px-5 pt-3 pb-5">
          {dias.map((g) => (
            <section key={g.clave} aria-label={DIA.format(g.fecha)}>
              <h4 className="mb-2 text-[11px] font-semibold tracking-wider text-muted uppercase">{DIA.format(g.fecha)}</h4>
              <ol className="relative space-y-3 border-l-2 border-border pl-5">
                {g.items.map((c) => {
                  const cambio = describir(c, quien);
                  return (
                    <li key={c.id} className="relative">
                      <span className="absolute top-0.5 -left-[31px] grid size-6 place-items-center rounded-full border-2 border-surface bg-surface-2 text-muted">{cambio.icono}</span>
                      <p className="text-[13.5px]">
                        <b className="font-semibold">{c.actorId ? quien(c.actorId) : "La IA o el sistema"}</b> {cambio.texto.charAt(0).toLowerCase() + cambio.texto.slice(1)}
                      </p>
                      <p className="flex items-center gap-1 text-[11.5px] text-muted">
                        {!c.actorId ? <Bot className="size-3" aria-hidden /> : null}
                        {HORA.format(new Date(c.at))}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}
