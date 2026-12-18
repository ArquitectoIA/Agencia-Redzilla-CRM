"use client";

import Link from "next/link";
import { useState } from "react";
import { KeyRound, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso, Card, CardHeader } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { authService } from "@/features/auth/api/auth.service";
import { IconoGoogle } from "@/features/auth/components/canal-icons";
import { mensajeDeError } from "@/features/auth/mensaje-de-error";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";

/** Una fila de «Cómo entras»: qué es, cómo está, y a la derecha su botón. En el celular el botón baja a su propia línea. */
function Fila({ icono, titulo, estado, children }: { icono: React.ReactNode; titulo: string; estado: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-foreground [&_svg]:size-5">{icono}</span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{titulo}</p>
          <p className="text-[13px] break-words text-muted">{estado}</p>
        </div>
      </div>
      {children}
    </li>
  );
}

/** Perfil de la persona: quién es, con qué entra y, si no tiene contraseña, cómo ponerse una. */
export function PerfilPage() {
  const user = useSession((s) => s.user);
  const cuenta = useActiveAccount();
  const [estado, setEstado] = useState<"listo" | "enviando" | "enviado">("listo");
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  // La contraseña se crea o cambia con el enlace que llega al correo: así una sesión abierta que alguien se llevó no puede fijar una.
  const enviarEnlace = async () => {
    setEstado("enviando");
    setError(null);
    try {
      await authService.forgotPassword(user.email);
      setEstado("enviado");
    } catch (e) {
      setError(mensajeDeError(e));
      setEstado("listo");
    }
  };

  const verbo = user.tienePassword ? "Cambiar contraseña" : "Crear contraseña";
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader title="Perfil" description="Quién eres y cómo entras a Redzy." />
      <div className="mt-6 space-y-6">
        <Card>
          <CardHeader title="Tu cuenta" />
          <dl className="space-y-3 px-5 pt-3 pb-5 text-sm">
            <div>
              <dt className="text-[13px] text-muted">Nombre</dt>
              <dd className="font-medium break-words">{user.name}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Correo</dt>
              <dd className="font-medium break-all">{user.email}</dd>
            </div>
            {cuenta ? (
              <div>
                <dt className="text-[13px] text-muted">Negocio</dt>
                <dd className="font-medium break-words">{cuenta.name}</dd>
                <dd className="mt-0.5 text-[13px] text-muted">
                  Para cambiar el nombre del negocio, ve a{" "}
                  <Link href="/ajustes" className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-2 hover:underline md:min-h-0">
                    Ajustes
                  </Link>
                  .
                </dd>
              </div>
            ) : null}
          </dl>
        </Card>

        <Card>
          <CardHeader title="Seguridad" description="Con qué puedes entrar a tu cuenta." />
          <ul className="mt-2 divide-y divide-border pb-2">
            <Fila icono={<IconoGoogle className="size-5" />} titulo="Google" estado={user.conGoogle ? "Entras con tu cuenta de Google." : "No usas Google para entrar."} />
            <Fila
              icono={<KeyRound />}
              titulo="Contraseña"
              estado={user.tienePassword ? "Tienes una contraseña." : "Todavía no tienes contraseña. Es opcional: puedes seguir entrando solo con Google."}
            >
              <Button type="button" variant="secondary" className="min-h-11 w-full sm:w-auto" loading={estado === "enviando"} disabled={estado === "enviado"} onClick={enviarEnlace}>
                <Mail className="size-4" /> {verbo}
              </Button>
            </Fila>
          </ul>
          <div className="space-y-2 px-5 pb-5">
            {estado === "enviado" ? (
              <Aviso tone="info">
                <ShieldCheck className="mr-1 inline size-4" /> Te enviamos un enlace a <strong className="break-all">{user.email}</strong>. Sirve una sola vez y vence en 1 hora. Revisa también el spam.
              </Aviso>
            ) : (
              <p className="text-[13px] text-muted">Te enviamos un enlace a tu correo para {user.tienePassword ? "cambiarla" : "crearla"}.</p>
            )}
            {error ? <Aviso tone="danger">{error}</Aviso> : null}
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
