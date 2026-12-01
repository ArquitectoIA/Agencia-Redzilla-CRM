"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Field, Input, Select, Skeleton, TagChip } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMemberMap } from "@/features/team";
import { formatPhone, timeAgo } from "@/lib/format";
import { useContactMutations, useContacts, useTags } from "../hooks/use-contacts";

export function ContactsPage() {
  const account = useActiveAccount();
  const params = useSearchParams();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tagId, setTagId] = useState("");
  const [creating, setCreating] = useState(() => params.get("nuevo") === "1");
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const query = useContacts({ search: search || undefined, tagId: tagId || undefined });
  const { data: tags } = useTags();
  const members = useMemberMap();
  const { create } = useContactMutations();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <PageContainer className="space-y-5">
      <PageHeader
        title="Contactos"
        description="Cada persona con un solo person_id, aunque escriba por varios canales o números."
        actions={
          account?.role !== "VIEWER" ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus /> Nuevo contacto
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre o teléfono (300 123 4567)" className="pl-9" />
        </div>
        <Select value={tagId} onChange={(e) => setTagId(e.target.value)} className="w-56">
          <option value="">Todas las etiquetas</option>
          {tags?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        {query.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState title="Aún no hay contactos aquí" description="Los contactos se crean solos cuando alguien escribe por un canal conectado. También puedes crearlos a mano." />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-surface-2/70 text-left text-[12px] text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nombre</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Teléfono</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Etiquetas</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Responsable</th>
                <th className="px-4 py-2.5 text-right font-medium">Puntaje</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Actividad</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} onClick={() => router.push(`/contactos/${c.id}`)} className="cursor-pointer border-t border-border/70 transition hover:bg-surface-2/50">
                  <td className="px-4 py-3">
                    <Link href={`/contactos/${c.id}`} className="flex items-center gap-3">
                      <Avatar name={c.name} size={34} />
                      <span>
                        <span className="block font-medium">{c.name ?? "Sin nombre"}</span>
                        {c.city ? <span className="block text-[12px] text-muted">{c.city}</span> : null}
                      </span>
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3 text-muted tabular md:table-cell">{formatPhone(c.identifiers.find((i) => i.type === "PHONE")?.value) || "—"}</td>
                  <td className="hidden px-4 py-3 lg:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {c.tags.slice(0, 3).map((t) => (
                        <TagChip key={t.tag.id} name={t.tag.name} color={t.tag.color} ai={t.source === "AI"} />
                      ))}
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-muted md:table-cell">{c.ownerId ? members.get(c.ownerId)?.name : "—"}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular">{c.score ?? "—"}</td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{timeAgo(c.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {query.hasNextPage ? (
          <div className="border-t border-border p-3 text-center">
            <Button size="sm" variant="ghost" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>
              Cargar más
            </Button>
          </div>
        ) : null}
      </div>

      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title="Nuevo contacto"
        description="Si el teléfono ya existe, se abre la misma persona (no se duplica)."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={create.isPending}
              disabled={!form.name.trim() || (!form.phone && !form.email)}
              onClick={() =>
                create.mutate(
                  { name: form.name, phone: form.phone || undefined, email: form.email || undefined },
                  {
                    onSuccess: (r) => {
                      setCreating(false);
                      router.push(`/contactos/${r.personId}`);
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
          <Field label="Nombre">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="Teléfono" hint="Acepta +57, espacios o puntos">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="300 123 4567" />
          </Field>
          <Field label="Correo">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
        </div>
      </Dialog>
    </PageContainer>
  );
}
