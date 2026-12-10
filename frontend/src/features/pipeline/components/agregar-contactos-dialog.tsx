"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Avatar, Input } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pipelineService } from "../api/pipeline.service";
import { usePipelineMutations } from "../hooks/use-pipeline";

/** Pone a mano en el embudo a contactos que todavía no están en él (entran en la primera etapa, con su chat si lo tienen). */
export function AgregarContactosDialog({ open, onOpenChange, pipelineId, pipelineName, stageId, stageName }: { open: boolean; onOpenChange: (v: boolean) => void; pipelineId: string; pipelineName: string; stageId?: string; stageName?: string }) {
  const account = useActiveAccount();
  const [texto, setTexto] = useState("");
  const [buscado, setBuscado] = useState("");
  const [elegidos, setElegidos] = useState<string[]>([]);
  const { addContacts } = usePipelineMutations();

  useEffect(() => {
    const t = setTimeout(() => setBuscado(texto.trim()), 250);
    return () => clearTimeout(t);
  }, [texto]);

  const { data, isPending } = useQuery({
    queryKey: ["pipeline", account?.id, "disponibles", pipelineId, buscado],
    queryFn: () => pipelineService.availableContacts(pipelineId, buscado),
    enabled: open && !!pipelineId,
  });

  const cerrar = (v: boolean) => {
    onOpenChange(v);
    if (!v) {
      setTexto("");
      setElegidos([]);
    }
  };
  const alternar = (id: string) => setElegidos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <Dialog
      open={open}
      onOpenChange={cerrar}
      title={stageName ? `Añadir a «${stageName}»` : "Agregar contactos al embudo"}
      description={`Elige los contactos que aún no están en «${pipelineName}». Quedan registrados en ${stageName ? `la columna «${stageName}»` : "la primera etapa"}.`}
      footer={
        <>
          <Button variant="ghost" onClick={() => cerrar(false)}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!elegidos.length} loading={addContacts.isPending} onClick={() => addContacts.mutate({ pipelineId, personIds: elegidos, stageId }, { onSuccess: () => cerrar(false) })}>
            {elegidos.length > 1 ? `Agregar ${elegidos.length} contactos` : "Agregar"}
          </Button>
        </>
      }
    >
      <Input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Busca por nombre, teléfono o correo" aria-label="Buscar contacto" />
      <div className="mt-3 max-h-72 space-y-1 overflow-y-auto" role="listbox" aria-multiselectable aria-label="Contactos disponibles">
        {isPending ? <p className="px-3 py-6 text-center text-sm text-muted">Buscando…</p> : null}
        {data && !data.length ? <p className="px-3 py-6 text-center text-sm text-muted">{buscado ? "Ningún contacto coincide." : "Todos tus contactos ya están en este embudo."}</p> : null}
        {data?.map((c) => {
          const marcado = elegidos.includes(c.id);
          const dato = c.identifiers.find((i) => i.type === "PHONE")?.value;
          return (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={marcado}
              onClick={() => alternar(c.id)}
              className={cn("flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2", marcado && "bg-brand-soft text-brand")}
            >
              <Avatar name={c.name ?? "?"} size={28} />
              <span className="min-w-0 flex-1 truncate font-medium">{c.name ?? "Sin nombre"}</span>
              <span className="text-xs text-muted">{dato ? formatPhone(dato) : c.identifiers[0]?.value}</span>
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", marcado ? "border-brand bg-brand text-brand-foreground" : "border-border-input")}>{marcado ? <Check className="size-3.5" /> : null}</span>
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}
