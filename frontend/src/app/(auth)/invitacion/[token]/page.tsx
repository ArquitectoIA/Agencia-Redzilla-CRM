"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/brand/brand";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { authService } from "@/features/auth/api/auth.service";
import { useSession } from "@/features/auth/store/session.store";

export default function InvitationPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const setSession = useSession((s) => s.setSession);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await authService.acceptInvitation(token, name, password);
      setSession(res.accessToken, res.user);
      router.replace("/bandeja");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <Logo className="mb-6 h-9" />
        <h1 className="font-display text-2xl font-extrabold">Únete a tu equipo</h1>
        <p className="text-sm text-muted">Crea tu contraseña para empezar a atender clientes.</p>
        <Field label="Tu nombre">
          <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
        </Field>
        <Field label="Contraseña" hint="Mínimo 10 caracteres. Si ya tienes cuenta en Redzy, escribe la de siempre.">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} />
        </Field>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" variant="primary" className="w-full" loading={loading}>
          Crear mi cuenta
        </Button>
      </form>
    </main>
  );
}
