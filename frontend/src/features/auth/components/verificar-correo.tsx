"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { authService } from "../api/auth.service";
import { entrarACuentaNueva } from "../entrar-cuenta-nueva";
import { mensajeDeError } from "../mensaje-de-error";
import { useLlaveDelEnlace } from "../use-llave-del-enlace";
import { AccesoMarco, BOTON_ACCESO, CAMPO_ACCESO, ENLACE_ACCESO } from "./acceso-marco";

/**
 * Pide la contraseña elegida: así nadie crea una cuenta con el correo de otra persona. Y como no verifica al abrir,
 * los filtros de correo que visitan los enlaces no gastan el de la persona.
 */
export function VerificarCorreo() {
  const router = useRouter();
  const llave = useLlaveDelEnlace();
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [clave, setClave] = useState("");

  const verificar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clave) return setError("Escribe la contraseña que elegiste.");
    setCargando(true);
    setError(null);
    try {
      entrarACuentaNueva(await authService.verifyEmail(llave ?? "", clave), (ruta) => router.replace(ruta));
    } catch (e) {
      setError(mensajeDeError(e));
      setCargando(false);
    }
  };

  const sinEnlace = llave === "";
  return (
    <AccesoMarco titulo="Verifica tu correo" subtitulo="Escribe la contraseña que elegiste y entras a tu cuenta.">
      <form onSubmit={verificar} noValidate className="space-y-3 text-left">
        <Field label="Contraseña">
          <Input type="password" aria-label="Contraseña" autoComplete="current-password" enterKeyHint="go" value={clave} onChange={(e) => setClave(e.target.value)} className={CAMPO_ACCESO} />
        </Field>
        {sinEnlace ? <p role="alert" className="text-sm text-danger">Este enlace está incompleto. Ábrelo desde el correo.</p> : null}
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" variant="primary" size="lg" className={BOTON_ACCESO} loading={cargando} disabled={!llave}>
          Verificar y entrar
        </Button>
      </form>
      <div className="mt-2 flex flex-wrap justify-center gap-x-4">
        <Link href="/registro" className={ENLACE_ACCESO}>
          Pedir otro enlace
        </Link>
        <Link href="/login" className={ENLACE_ACCESO}>
          Ir al ingreso
        </Link>
      </div>
    </AccesoMarco>
  );
}
