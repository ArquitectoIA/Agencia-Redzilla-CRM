"use client";

import { Command } from "cmdk";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { UserRound } from "lucide-react";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { formatPhone } from "@/lib/format";
import { useBroadcastsAccess } from "@/features/broadcasts";
import { PLATFORM_NAV, PRIMARY_NAV, SECONDARY_NAV, entradasVisibles } from "../navigation";

/** Paleta de comandos (flexibilidad y eficiencia para expertos). */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const account = useActiveAccount();
  const isAdmin = useSession((s) => s.user?.isPlatformAdmin);
  const { data: contacts } = useQuery({
    queryKey: ["palette-contacts", account?.id, search],
    queryFn: () => contactsService.list({ search, take: 6 }),
    enabled: open && !!account && search.length >= 2,
  });
  const difusiones = useBroadcastsAccess().canSend;
  const go = (href: string) => {
    onOpenChange(false);
    setSearch("");
    router.push(href);
  };
  const nav = [...PRIMARY_NAV, ...entradasVisibles(SECONDARY_NAV, account?.role, { difusiones }), ...(isAdmin ? PLATFORM_NAV : [])];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="fixed top-[15vh] left-1/2 z-50 w-[calc(100%-32px)] max-w-xl -translate-x-1/2 animate-slide-up overflow-hidden rounded-2xl border border-border bg-surface shadow-pop">
          <DialogPrimitive.Title className="sr-only">Buscar</DialogPrimitive.Title>
          <Command shouldFilter={false} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted [&_[cmdk-group-heading]]:uppercase">
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Busca un contacto por nombre o teléfono, o ve a una sección…"
              className="h-14 w-full border-b border-border bg-transparent px-5 text-[15px] outline-none placeholder:text-muted"
            />
            <Command.List className="scroll-thin max-h-[50vh] overflow-y-auto p-2">
              <Command.Empty className="py-8 text-center text-sm text-muted">Sin resultados</Command.Empty>
              {contacts?.items.length ? (
                <Command.Group heading="Contactos">
                  {contacts.items.map((c) => (
                    <Command.Item key={c.id} value={c.id} onSelect={() => go(`/contactos/${c.id}`)} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm data-[selected=true]:bg-surface-2">
                      <UserRound className="size-4 text-muted" />
                      <span className="flex-1">{c.name ?? "Sin nombre"}</span>
                      <span className="text-xs text-muted">{formatPhone(c.identifiers.find((i) => i.type === "PHONE")?.value)}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
              <Command.Group heading="Ir a">
                {nav
                  .filter((n) => !search || n.label.toLowerCase().includes(search.toLowerCase()))
                  .map((n) => (
                    <Command.Item key={n.href} value={n.href} onSelect={() => go(n.href)} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm data-[selected=true]:bg-surface-2">
                      <n.icon className="size-4 text-muted" />
                      {n.label}
                    </Command.Item>
                  ))}
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
