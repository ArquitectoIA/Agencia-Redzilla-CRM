"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, CreditCard, LogIn, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { PERIODOS, valorConCatalogo } from "@/features/shell/planes";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useSession } from "@/features/auth/store/session.store";
import { refreshSession } from "@/lib/api/client";
import { marcarEntradaSinChat } from "@/features/shell/entrada";
import { formatNumber, formatUsd, timeAgo } from "@/lib/format";
import type { AdminAccount } from "../api/admin.service";
import { AccionDeCuenta, type TipoDeAccion } from "./accion-de-cuenta";
import { EstadoDeLaCuenta, textoDeDias, textoDeRenovacion } from "./estado-de-cuenta";
import { PagosDeCuenta } from "./pagos-de-cuenta";
import { PlanesEditor } from "./planes-editor";
import { TarjetaDeEmpresa } from "./tarjeta-de-empresa";
import { useAdminAccounts, useAdminMutations, useAgencies, usePlanes } from "../hooks/use-admin";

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
  const { data: planes } = usePlanes();
  const { data: accounts, isPending } = useAdminAccounts(agencyId || undefined);
  const { createAgency, createAccount, setPlan, setPlanDue, setPlanPeriod } = useAdminMutations();
  const [newAgency, setNewAgency] = useState(false);
  const [newAccount, setNewAccount] = useState(false);
  const [agencyForm, setAgencyForm] = useState({ name: "", color: "#e52228" });
  const [form, setForm] = useState({ agencyId: "", name: "", niche: "", ownerName: "", ownerEmail: "", ownerPassword: "" });
  const [invite, setInvite] = useState<string | null>(null);
  // A6 · La acción en curso (extender, activar, suspender) y la empresa de la que se abrió el historial de pagos.
  const [accion, setAccion] = useState<{ tipo: TipoDeAccion; cuenta: AdminAccount } | null>(null);
  const [verPagos, setVerPagos] = useState<AdminAccount | null>(null);

  const totals = (accounts ?? []).reduce(
    (t, a) => ({ contacts: t.contacts + a.counts.persons, conversations: t.conversations + a.counts.conversations, ai: t.ai + a.aiSpendMonthUsd }),
    { contacts: 0, conversations: 0, ai: 0 },
  );

  async function enter(accountId: string) {
    // El operador entra a cualquier cuenta como propietario; la sesión trae la lista actualizada.
    if (!user?.accounts.some((a) => a.id === accountId)) await refreshSession();
    setActiveAccount(accountId);
    qc.clear();
    marcarEntradaSinChat();
    router.push("/bandeja");
  }

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Empresas"
        description="Plataforma → agencias (marca blanca) → cuentas de clientes, cada una con sus datos aislados."
        actions={
          <>
            <Button className="h-11 sm:h-10" onClick={() => setNewAgency(true)}>
              <Building2 /> Nueva agencia
            </Button>
            <Button variant="primary" className="h-11 sm:h-10" onClick={() => setNewAccount(true)}>
              <Plus /> Nueva empresa
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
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
            <Select value={agencyId} onChange={(e) => setAgencyId(e.target.value)} className="h-11 w-full text-base sm:h-9 sm:w-56 sm:text-sm">
              <option value="">Todas las agencias</option>
              {agencies?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          }
        />
        {/* Celular: cada empresa es una tarjeta (sin tabla ancha). Desde 768 px vuelve la tabla. */}
        <div className="p-3 md:hidden">
          {isPending ? (
            <Skeleton className="h-32" />
          ) : (
            <ul className="space-y-3" aria-label="Empresas">
              {accounts?.map((a) => (
                <TarjetaDeEmpresa
                  key={a.id}
                  cuenta={a}
                  valor={valorConCatalogo(a.plan, a.planPeriodo, planes)}
                  onPlan={(plan) => setPlan.mutate({ id: a.id, plan })}
                  onPeriodo={(periodo) => setPlanPeriod.mutate({ id: a.id, periodo })}
                  onVence={(vence) => setPlanDue.mutate({ id: a.id, vence })}
                  onEntrar={() => enter(a.id)}
                  onAccion={(tipo) => setAccion({ tipo, cuenta: a })}
                  onPagos={() => setVerPagos(a)}
                />
              ))}
            </ul>
          )}
        </div>
        <div className="hidden p-2 md:block">
          {isPending ? (
            <Skeleton className="m-3 h-32" />
          ) : (
            <table className="w-full table-fixed text-sm">
              <thead className="text-left text-[12px] text-muted">
                <tr>
                  <th className="w-[26%] px-3 py-2 font-medium">Empresa</th>
                  <th className="w-[12%] px-3 py-2 font-medium">Plan</th>
                  <th className="w-[15%] px-3 py-2 font-medium">Renovación</th>
                  <th className="w-[10%] px-3 py-2 text-right font-medium whitespace-nowrap">Valor del plan</th>
                  <th className="w-[15%] px-3 py-2 font-medium">Estado</th>
                  <th className="w-[22%] px-3 py-2 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {accounts?.map((a) => (
                  <tr key={a.id} className="border-t border-border/70 align-top">
                    <td className="px-3 py-3">
                      <p className="font-medium break-words">{a.name}</p>
                      <p className="text-[12px] break-words text-muted">
                        {a.agency.name} · {a.niche ?? a.slug} · creada {timeAgo(a.createdAt)}
                      </p>
                      <p className="text-[12px] text-muted tabular">
                        {a.counts.memberships} usuarios · {a.counts.channels} canales · {formatNumber(a.counts.persons)} contactos
                      </p>
                      {/* Dato de conexión de WhatsApp: API oficial o coexistencia (la app del celular sigue activa). */}
                      {a.whatsappModes.length ? (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {a.whatsappModes.map((m) => (
                            <span key={m} className={m === "API" ? "rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700" : "rounded-full bg-violet-500/12 px-2 py-0.5 text-[11px] font-semibold text-violet-700"}>
                              {m === "API" ? "API" : "Coexistente"}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      {/* Demo (5 días gratis), Básico o Profesional. Si la cuenta trae otro nombre, se conserva en la lista. */}
                      <Select
                        value={a.plan}
                        aria-label={`Plan de ${a.name}`}
                        className="h-8 w-full"
                        onChange={(e) => {
                          const plan = e.currentTarget.value;
                          if (plan !== a.plan) setPlan.mutate({ id: a.id, plan });
                        }}
                      >
                        {["Demo", "Básico", "Profesional"].includes(a.plan) ? null : <option value={a.plan}>{a.plan}</option>}
                        <option value="Demo">Demo</option>
                        <option value="Básico">Básico</option>
                        <option value="Profesional">Profesional</option>
                      </Select>
                    </td>
                    <td className="px-3 py-3">
                      {/* Fecha de renovación: faltando 3 días la cuenta ve «Vence» (amarillo); el día del vencimiento sin pago queda bloqueada y solo puede pagar, desconectar su WhatsApp o escribir a asistencia. En Demo es el último día gratis. Vacía = al día. */}
                      <Select
                        value={a.planPeriodo}
                        aria-label={`Periodo de renovación de ${a.name}`}
                        className="mb-1 h-8 w-full"
                        onChange={(e) => setPlanPeriod.mutate({ id: a.id, periodo: e.currentTarget.value })}
                      >
                        {PERIODOS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </Select>
                      <Input
                        key={a.planVenceEl ?? "sin-fecha"}
                        type="date"
                        defaultValue={a.planVenceEl?.slice(0, 10) ?? ""}
                        aria-label={`Fecha de renovación del plan de ${a.name}`}
                        className="h-8 w-full px-2"
                        onChange={(e) => {
                          const vence = e.currentTarget.value || null;
                          if (vence !== (a.planVenceEl?.slice(0, 10) ?? null)) setPlanDue.mutate({ id: a.id, vence });
                        }}
                      />
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular">{valorConCatalogo(a.plan, a.planPeriodo, planes)}</td>
                    <td className="px-3 py-3">
                      <EstadoDeLaCuenta cuenta={a} />
                      <p className="mt-1 text-[12px] font-semibold" data-testid="dias-de-cuenta">
                        {textoDeDias(a)}
                      </p>
                      {textoDeRenovacion(a) ? <p className="text-[12px] text-muted">{textoDeRenovacion(a)}</p> : null}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <Button size="sm" disabled={a.plan.trim().toLowerCase() !== "demo" || a.estado === "SUSPENDIDA"} onClick={() => setAccion({ tipo: "extender", cuenta: a })} aria-label={`Extender prueba de ${a.name}`}>
                          Extender
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => setAccion({ tipo: "activar", cuenta: a })} aria-label={`Activar ${a.name}`}>
                          Activar
                        </Button>
                        <Button size="sm" variant="danger" disabled={a.estado === "SUSPENDIDA"} onClick={() => setAccion({ tipo: "suspender", cuenta: a })} aria-label={`Suspender ${a.name}`}>
                          Suspender
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setVerPagos(a)} aria-label={`Ver pagos de ${a.name}`}>
                          <CreditCard /> Pagos
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => enter(a.id)}>
                          <LogIn /> Entrar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="border-t border-border px-5 py-3 text-[13px] text-muted">
          El tope diario de IA de cada plan se edita en «IA de la plataforma»:{" "}
          <Link href="/admin/ia-plataforma" className="inline-flex min-h-11 items-center font-semibold text-brand underline sm:min-h-0">
            Editar el tope de IA por plan
          </Link>
          .
        </p>
      </Card>

      <PlanesEditor />

      {accion ? <AccionDeCuenta key={accion.tipo + accion.cuenta.id} tipo={accion.tipo} cuenta={accion.cuenta} onClose={() => setAccion(null)} /> : null}
      {verPagos ? <PagosDeCuenta cuenta={verPagos} onClose={() => setVerPagos(null)} /> : null}

      <Dialog
        open={newAgency}
        onOpenChange={setNewAgency}
        title="Nueva agencia"
        className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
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
            <Input className="h-11 text-base" value={agencyForm.name} onChange={(e) => setAgencyForm({ ...agencyForm, name: e.target.value })} />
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
        className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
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
              <Select className="h-11 text-base" value={form.agencyId} onChange={(e) => setForm({ ...form, agencyId: e.target.value })}>
                <option value="">Elige la agencia</option>
                {agencies?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Nombre de la empresa">
              <Input className="h-11 text-base" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Nicho">
              <Input className="h-11 text-base" value={form.niche} onChange={(e) => setForm({ ...form, niche: e.target.value })} placeholder="Odontología, moda…" />
            </Field>
            <Field label="Nombre del propietario">
              <Input className="h-11 text-base" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
            </Field>
            <Field label="Correo del propietario">
              <Input type="email" inputMode="email" autoComplete="off" className="h-11 text-base" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} />
            </Field>
            <Field label="Contraseña inicial (opcional)" hint="Vacío = se genera un enlace de invitación" className="sm:col-span-2">
              <Input type="password" autoComplete="new-password" className="h-11 text-base" value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} />
            </Field>
          </div>
        )}
      </Dialog>
    </PageContainer>
  );
}
