"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, LogIn, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Field, Input, Select, Skeleton, Switch } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useSession } from "@/features/auth/store/session.store";
import { refreshSession } from "@/lib/api/client";
import { formatNumber, formatUsd, timeAgo } from "@/lib/format";
import { useAdminAccounts, useAdminMutations, useAgencies } from "../hooks/use-admin";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

/** Panel central: varias empresas con sus datos separados. */
export function TenantsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const setActiveAccount = useSession((s) => s.setActiveAccount);
  const user = useSession((s) => s.user);
  const [agencyId, setAgencyId] = useState("");
  const { data: agencies } = useAgencies();
  const { data: accounts, isPending } = useAdminAccounts(agencyId || undefined);
  const { createAgency, createAccount, setStatus } = useAdminMutations();
  const [newAgency, setNewAgency] = useState(false);
  const [newAccount, setNewAccount] = useState(false);
  const [agencyForm, setAgencyForm] = useState({ name: "", color: "#e52228" });
  const [form, setForm] = useState({ agencyId: "", name: "", niche: "", ownerName: "", ownerEmail: "", ownerPassword: "" });
  const [invite, setInvite] = useState<string | null>(null);

  const totals = (accounts ?? []).reduce(
    (t, a) => ({ contacts: t.contacts + a.counts.persons, conversations: t.conversations + a.counts.conversations, ai: t.ai + a.aiSpendMonthUsd }),
    { contacts: 0, conversations: 0, ai: 0 },
  );

  async function enter(accountId: string) {
    // El operador entra a cualquier cuenta como propietario; la sesión trae la lista actualizada.
    if (!user?.accounts.some((a) => a.id === accountId)) await refreshSession();
    setActiveAccount(accountId);
    qc.clear();
    router.push("/inicio");
  }

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Empresas"
        description="Plataforma → agencias (marca blanca) → cuentas de clientes, cada una con sus datos aislados."
        actions={
          <>
            <Button onClick={() => setNewAgency(true)}>
              <Building2 /> Nueva agencia
            </Button>
            <Button variant="primary" onClick={() => setNewAccount(true)}>
              <Plus /> Nueva empresa
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-[12px] text-muted">Agencias</p>
          <p className="font-display text-2xl font-bold">{agencies?.length ?? "—"}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] text-muted">Empresas</p>
          <p className="font-display text-2xl font-bold">{accounts?.length ?? "—"}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] text-muted">Contactos totales</p>
          <p className="font-display text-2xl font-bold">{formatNumber(totals.contacts)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] text-muted">Gasto de IA del mes</p>
          <p className="font-display text-2xl font-bold">{formatUsd(totals.ai, 2)}</p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Cuentas de clientes"
          action={
            <Select value={agencyId} onChange={(e) => setAgencyId(e.target.value)} className="h-9 w-56">
              <option value="">Todas las agencias</option>
              {agencies?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          }
        />
        <div className="overflow-x-auto p-2">
          {isPending ? (
            <Skeleton className="m-3 h-32" />
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-[12px] text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Empresa</th>
                  <th className="px-3 py-2 font-medium">Agencia</th>
                  <th className="px-3 py-2 text-right font-medium">Usuarios</th>
                  <th className="px-3 py-2 text-right font-medium">Canales</th>
                  <th className="px-3 py-2 text-right font-medium">Contactos</th>
                  <th className="px-3 py-2 text-right font-medium">Conversaciones</th>
                  <th className="px-3 py-2 text-right font-medium">IA del mes</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {accounts?.map((a) => (
                  <tr key={a.id} className="border-t border-border/70">
                    <td className="px-3 py-3">
                      <p className="font-medium">{a.name}</p>
                      <p className="text-[12px] text-muted">
                        {a.niche ?? a.slug} · creada {timeAgo(a.createdAt)}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-muted">{a.agency.name}</td>
                    <td className="px-3 py-3 text-right tabular">{a.counts.memberships}</td>
                    <td className="px-3 py-3 text-right tabular">{a.counts.channels}</td>
                    <td className="px-3 py-3 text-right tabular">{formatNumber(a.counts.persons)}</td>
                    <td className="px-3 py-3 text-right tabular">{formatNumber(a.counts.conversations)}</td>
                    <td className="px-3 py-3 text-right font-semibold tabular">{formatUsd(a.aiSpendMonthUsd)}</td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2">
                        <Switch checked={a.status === "ACTIVE"} onCheckedChange={(v) => setStatus.mutate({ id: a.id, status: v ? "ACTIVE" : "SUSPENDED" })} label="Activa" />
                        <Badge tone={a.status === "ACTIVE" ? "success" : "danger"}>{a.status === "ACTIVE" ? "Activa" : "Suspendida"}</Badge>
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => enter(a.id)}>
                        <LogIn /> Entrar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <Dialog
        open={newAgency}
        onOpenChange={setNewAgency}
        title="Nueva agencia"
        description="Revende la plataforma con su propio nombre y color."
        footer={
          <Button
            variant="primary"
            disabled={!agencyForm.name}
            loading={createAgency.isPending}
            onClick={() =>
              createAgency.mutate({ name: agencyForm.name, slug: slugify(agencyForm.name), branding: { primaryColor: agencyForm.color } }, { onSuccess: () => setNewAgency(false) })
            }
          >
            Crear agencia
          </Button>
        }
      >
        <div className="space-y-3">
          <Field label="Nombre">
            <Input value={agencyForm.name} onChange={(e) => setAgencyForm({ ...agencyForm, name: e.target.value })} />
          </Field>
          <Field label="Color de marca">
            <input type="color" value={agencyForm.color} onChange={(e) => setAgencyForm({ ...agencyForm, color: e.target.value })} className="h-10 w-16 rounded-lg border border-border" />
          </Field>
        </div>
      </Dialog>

      <Dialog
        open={newAccount}
        onOpenChange={(v) => (setNewAccount(v), setInvite(null))}
        title="Nueva empresa"
        description="Se crea con embudo, etiquetas, plantillas y agente de IA por defecto."
        footer={
          invite ? (
            <Button onClick={() => (navigator.clipboard.writeText(invite), setNewAccount(false), setInvite(null))}>Copiar enlace y cerrar</Button>
          ) : (
            <Button
              variant="primary"
              disabled={!form.agencyId || !form.name || !form.ownerEmail || !form.ownerName}
              loading={createAccount.isPending}
              onClick={() =>
                createAccount.mutate(
                  { ...form, slug: slugify(form.name), niche: form.niche || undefined, ownerPassword: form.ownerPassword || undefined },
                  {
                    onSuccess: (r) => {
                      if (r.invitationToken) setInvite(`${window.location.origin}/invitacion/${r.invitationToken}`);
                      else setNewAccount(false);
                    },
                  },
                )
              }
            >
              Crear empresa
            </Button>
          )
        }
      >
        {invite ? (
          <div className="space-y-2 text-sm">
            <p>Comparte este enlace con el propietario para que cree su contraseña:</p>
            <code className="block rounded-lg bg-surface-2 p-3 text-[12px] break-all">{invite}</code>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Agencia" className="sm:col-span-2">
              <Select value={form.agencyId} onChange={(e) => setForm({ ...form, agencyId: e.target.value })}>
                <option value="">Elige la agencia</option>
                {agencies?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Nombre de la empresa">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Nicho">
              <Input value={form.niche} onChange={(e) => setForm({ ...form, niche: e.target.value })} placeholder="Odontología, moda…" />
            </Field>
            <Field label="Nombre del propietario">
              <Input value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
            </Field>
            <Field label="Correo del propietario">
              <Input type="email" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} />
            </Field>
            <Field label="Contraseña inicial (opcional)" hint="Vacío = se genera un enlace de invitación" className="sm:col-span-2">
              <Input type="password" value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} />
            </Field>
          </div>
        )}
      </Dialog>
    </PageContainer>
  );
}
