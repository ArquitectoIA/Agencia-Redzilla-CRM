"use client";

import { useState } from "react";
import { Building2, Check, Mail, Pencil, Plus, Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Input } from "@/components/ui/primitives";
import { useContactMutations } from "../hooks/use-contacts";
import type { Person } from "../types";

/** Datos fijos de la ficha: el resto de `customFields` son los que la persona agrega. */
const EMPRESA = "empresa";
const MAX_CAMPOS = 30;

const texto = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/**
 * «Datos adicionales»: correo y empresa, más los campos que el equipo necesite agregar sobre este cliente
 * (cargo, cumpleaños, documento, dirección…). Cada dato se edita en su sitio.
 */
export function DatosAdicionales({ person, puedeEditar }: { person: Person; puedeEditar: boolean }) {
  const m = useContactMutations(person.id);
  const correo = person.identifiers.find((i) => i.type === "EMAIL" && !i.retiredAt)?.value ?? "";
  const campos = person.customFields ?? {};
  const extras = Object.entries(campos).filter(([k, v]) => k !== EMPRESA && texto(v) !== "");
  const [nuevo, setNuevo] = useState<{ nombre: string; valor: string } | null>(null);

  const guardarCampo = (clave: string, valor: string) => m.update.mutate({ customFields: { ...campos, [clave]: valor.trim() } });
  const quitarCampo = (clave: string) => {
    const { [clave]: _quitado, ...resto } = campos;
    void _quitado;
    m.update.mutate({ customFields: resto });
  };
  const repetido = !!nuevo && (nuevo.nombre.trim().toLowerCase() === EMPRESA || Object.keys(campos).some((k) => k.toLowerCase() === nuevo.nombre.trim().toLowerCase()));
  const puedeAgregar = !!nuevo && nuevo.nombre.trim() !== "" && nuevo.valor.trim() !== "" && !repetido;

  return (
    <Card>
      <CardHeader title="Datos adicionales" description="Lo que necesitas saber de este cliente" />
      <dl className="space-y-1 px-3 pt-2 pb-3">
        <Fila icono={<Mail className="size-4" />} etiqueta="Correo" valor={correo} tipo="email" puedeEditar={puedeEditar} ocupado={m.setEmail.isPending} onGuardar={(v) => m.setEmail.mutate(v)} vacio="Agregar correo" />
        <Fila icono={<Building2 className="size-4" />} etiqueta="Empresa" valor={texto(campos[EMPRESA])} puedeEditar={puedeEditar} ocupado={m.update.isPending} onGuardar={(v) => guardarCampo(EMPRESA, v)} vacio="Agregar empresa" />
        {extras.map(([k, v]) => (
          <Fila key={k} icono={<Tag className="size-4" />} etiqueta={k} valor={texto(v)} puedeEditar={puedeEditar} ocupado={m.update.isPending} onGuardar={(val) => (val.trim() ? guardarCampo(k, val) : quitarCampo(k))} onQuitar={() => quitarCampo(k)} vacio="—" />
        ))}
      </dl>

      {puedeEditar ? (
        <div className="border-t border-border px-5 py-3">
          {nuevo ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!puedeAgregar) return;
                guardarCampo(nuevo.nombre.trim(), nuevo.valor);
                setNuevo(null);
              }}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <Input autoFocus value={nuevo.nombre} maxLength={40} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Título del dato (ej. Cargo)" aria-label="Título del dato" />
                <Input value={nuevo.valor} maxLength={300} onChange={(e) => setNuevo({ ...nuevo, valor: e.target.value })} placeholder="Descripción" aria-label="Descripción del dato" />
              </div>
              {repetido ? <p className="text-[12px] text-warning">Ya existe un dato con ese nombre.</p> : null}
              <div className="flex gap-2">
                <Button type="submit" variant="primary" size="sm" disabled={!puedeAgregar} loading={m.update.isPending}>
                  Guardar dato
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setNuevo(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setNuevo({ nombre: "", valor: "" })} disabled={Object.keys(campos).length >= MAX_CAMPOS}>
              <Plus /> Agregar campo
            </Button>
          )}
        </div>
      ) : null}
    </Card>
  );
}

function Fila({ icono, etiqueta, valor, vacio, tipo = "text", puedeEditar, ocupado, onGuardar, onQuitar }: { icono: React.ReactNode; etiqueta: string; valor: string; vacio: string; tipo?: "text" | "email"; puedeEditar: boolean; ocupado: boolean; onGuardar: (v: string) => void; onQuitar?: () => void }) {
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState(valor);
  const empezar = () => {
    setBorrador(valor);
    setEditando(true);
  };
  const guardar = () => {
    setEditando(false);
    if (borrador.trim() !== valor) onGuardar(borrador);
  };

  return (
    <div className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2/60">
      <span className="text-muted">{icono}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-semibold tracking-wide text-muted uppercase">{etiqueta}</dt>
        {editando ? (
          <form
            className="mt-0.5 flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              guardar();
            }}
          >
            <Input autoFocus type={tipo} value={borrador} maxLength={tipo === "email" ? 200 : 300} onChange={(e) => setBorrador(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditando(false)} className="h-8" aria-label={etiqueta} />
            <Button type="submit" variant="secondary" size="sm" aria-label="Guardar">
              <Check />
            </Button>
          </form>
        ) : (
          <dd className={valor ? "truncate text-[14px] font-medium" : "text-[13px] text-muted"}>{valor || vacio}</dd>
        )}
      </div>
      {puedeEditar && !editando ? (
        <div className="flex shrink-0 gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
          <button type="button" onClick={empezar} disabled={ocupado} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground" aria-label={`Editar ${etiqueta}`}>
            <Pencil className="size-3.5" />
          </button>
          {onQuitar ? (
            <button type="button" onClick={onQuitar} disabled={ocupado} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-danger" aria-label={`Quitar ${etiqueta}`}>
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
