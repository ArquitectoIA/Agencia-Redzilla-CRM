"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Field, Input, Select } from "@/components/ui/primitives";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { usePipelineMutations, usePipelines } from "../hooks/use-pipeline";

export function NewOpportunityDialog({ open, onOpenChange, personId: fixedPerson, pipelineId: embudoInicial }: { open: boolean; onOpenChange: (v: boolean) => void; personId?: string; pipelineId?: string }) {
  const account = useActiveAccount();
  const [search, setSearch] = useState("");
  const [personId, setPersonId] = useState(fixedPerson ?? "");
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const { create } = usePipelineMutations();
  const { data: embudos } = usePipelines();
  const [embudoElegido, setEmbudoElegido] = useState("");
  const embudoId = embudoElegido || embudoInicial || embudos?.find((p) => p.isDefault)?.id || "";
  const { data } = useQuery({
    queryKey: ["opp-contacts", account?.id, search],
    queryFn: () => contactsService.list({ search, take: 6 }),
    enabled: open && !fixedPerson,
  });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Nueva ${account?.saleLabel?.toLowerCase() ?? "oportunidad"}`}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!personId || !title.trim()}
            loading={create.isPending}
            onClick={() =>
              create.mutate(
                { personId, title, value: Number(value.replace(/[^\d]/g, "")) || 0, pipelineId: embudoId || undefined },
                {
                  onSuccess: () => {
                    onOpenChange(false);
                    setTitle("");
                    setValue("");
                  },
                },
              )
            }
          >
            Crear
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {!fixedPerson ? (
          <Field label="Contacto">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Busca por nombre o teléfono" />
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {data?.items.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setPersonId(c.id);
                    if (!title) setTitle(c.name ?? "");
                  }}
                  className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2", personId === c.id && "bg-brand-soft text-brand")}
                >
                  {c.name ?? "Sin nombre"}
                  <span className="text-xs text-muted">{formatPhone(c.identifiers.find((i) => i.type === "PHONE")?.value)}</span>
                </button>
              ))}
            </div>
          </Field>
        ) : null}
        {embudos && embudos.length > 1 ? (
          <Field label="Embudo">
            <Select value={embudoId} onChange={(e) => setEmbudoElegido(e.target.value)}>
              {embudos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Título">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Plan Pro · 3 números" />
        </Field>
        <Field label={`Valor (${account?.currency ?? "COP"})`}>
          <Input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0" />
        </Field>
      </div>
    </Dialog>
  );
}
