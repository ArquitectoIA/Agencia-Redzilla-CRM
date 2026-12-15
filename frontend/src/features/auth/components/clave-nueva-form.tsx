"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { authService } from "../api/auth.service";
import { mensajeDeError } from "../mensaje-de-error";
import { useSession } from "../store/session.store";
import { useLlaveDelEnlace } from "../use-llave-del-enlace";
import { AccesoMarco, BOTON_ACCESO, CAMPO_ACCESO, ENLACE_ACCESO } from "./acceso-marco";

export function ClaveNuevaForm() {
  const router = useRouter();
  const llave = useLlaveDelEnlace();
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clave.length < 10) return setError("Usa al menos 10 caracteres.");
    setCargando(true);
    setError(null);
    try {
      const res = await authService.resetPassword(llave ?? "", clave);
      useSession.getState().setSession(res.accessToken, res.user);
      router.replace(res.user.accounts.length ? "/bandeja" : "/admin/empresas");
    } catch (err) {
      setError(mensajeDeError(err));
      setCargando(false);
    }
  };

  return (
    <AccesoMarco titulo="Contraseña nueva" subtitulo="Al guardarla se cierran las demás sesiones de tu cuenta.">
      <form onSubmit={guardar} noValidate className="space-y-3 text-left">
        <Field label="Contraseña nueva" hint="Mínimo 10 caracteres">
          <Input type="password" aria-label="Contraseña nueva" autoComplete="new-password" enterKeyHint="go" value={clave} onChange={(e) => setClave(e.target.value)} className={CAMPO_ACCESO} />
        </Field>
        {llave === "" ? <p role="alert" className="text-sm text-danger">Este enlace está incompleto. Ábrelo desde el correo.</p> : null}
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" variant="primary" size="lg" className={BOTON_ACCESO} loading={cargando} disabled={!llave}>
          Guardar y entrar
        </Button>
      </form>
      <Link href="/login" className={ENLACE_ACCESO}>
        Ir al ingreso
      </Link>
    </AccesoMarco>
  );
}
