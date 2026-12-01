"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { authService } from "../api/auth.service";
import { useSession } from "../store/session.store";

const schema = z.object({
  email: z.string().email("Escribe un correo válido"),
  password: z.string().min(1, "Escribe tu contraseña"),
});
type Values = z.infer<typeof schema>;

const DEMO_USERS = [
  { email: "gerente@redzilla.co", label: "Gerente" },
  { email: "asesor1@redzilla.co", label: "Asesor" },
  { email: "operador@redzy.app", label: "Operador" },
];

export function LoginForm() {
  const router = useRouter();
  const setSession = useSession((s) => s.setSession);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const res = await authService.login(values.email, values.password);
      setSession(res.accessToken, res.user);
      router.replace(res.user.accounts.length ? "/inicio" : "/admin/empresas");
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Correo">
        <Input type="email" autoComplete="email" placeholder="tu@empresa.com" autoFocus {...form.register("email")} />
        {form.formState.errors.email ? <p className="mt-1 text-xs text-danger">{form.formState.errors.email.message}</p> : null}
      </Field>
      <Field label="Contraseña">
        <Input type="password" autoComplete="current-password" placeholder="••••••••" {...form.register("password")} />
      </Field>
      {error ? <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={form.formState.isSubmitting}>
        Entrar
      </Button>
      {process.env.NODE_ENV !== "production" ? (
        <div className="rounded-xl border border-dashed border-border p-3">
          <p className="text-xs text-muted">Demo · contraseña <code className="font-mono">Redzy2026!</code></p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DEMO_USERS.map((u) => (
              <button
                type="button"
                key={u.email}
                className="rounded-md bg-surface-2 px-2 py-1 text-xs hover:bg-border"
                onClick={() => {
                  form.setValue("email", u.email);
                  form.setValue("password", "Redzy2026!");
                }}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </form>
  );
}
