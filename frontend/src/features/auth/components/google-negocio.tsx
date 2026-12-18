"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { authService } from "../api/auth.service";
import { entrarACuentaNueva } from "../entrar-cuenta-nueva";
import { mensajeDeError } from "../mensaje-de-error";
import { useLlaveDelEnlace } from "../use-llave-del-enlace";
import { AccesoMarco, BOTON_ACCESO, CAMPO_ACCESO, ENLACE_ACCESO } from "./acceso-marco";

/**
 * Último paso de quien entra con Google por primera vez: el nombre del negocio, ya escrito con el nombre de la persona.
 * El correo ya está verificado por Google, así que no hay correo de confirmación ni contraseña.
 */
export function GoogleNegocio() {
  const router = useRouter();
  const llave = useLlaveDelEnlace();
  const [datos, setDatos] = useState<{ name: string; email: string } | null>(null);
  const [negocio, setNegocio] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [vencido, setVencido] = useState(false);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!llave) return;
    let vigente = true;
    authService
      .googlePending(llave)
      .then((d) => {
        if (!vigente) return;
        setDatos(d);
        setNegocio(d.name);
      })
      .catch((e) => {
        if (!vigente) return;
        setVencido(true);
        setError(mensajeDeError(e));
      });
    return () => {
      vigente = false;
    };
  }, [llave]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = negocio.trim();
    if (nombre.length < 2) return setError("Escribe el nombre de tu negocio.");
    setCargando(true);
    setError(null);
    try {
      entrarACuentaNueva(await authService.googleComplete(llave ?? "", nombre), (ruta) => router.replace(ruta));
    } catch (e) {
      setError(mensajeDeError(e));
      setCargando(false);
    }
  };

  const sinEnlace = llave === "" || vencido;
  return (
    <AccesoMarco
      conRedzy
      titulo="Un último paso"
      subtitulo={
        datos ? (
          <>
            Entraste con Google como <strong className="break-all">{datos.email}</strong>. ¿Cómo se llama tu negocio?
          </>
        ) : (
          "¿Cómo se llama tu negocio?"
        )
      }
    >
      <form onSubmit={crear} noValidate className="space-y-3 text-left">
        <Field label="Nombre del negocio" hint="Lo puedes cambiar después en Ajustes.">
          <Input
            type="text"
            aria-label="Nombre del negocio"
            autoComplete="organization"
            enterKeyHint="go"
            maxLength={80}
            value={negocio}
            onChange={(e) => setNegocio(e.target.value)}
            disabled={!datos}
            className={CAMPO_ACCESO}
          />
        </Field>
        {sinEnlace && !error ? <p role="alert" className="text-sm text-danger">Este enlace está incompleto. Entra con Google otra vez.</p> : null}
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" variant="primary" size="lg" className={BOTON_ACCESO} loading={cargando} disabled={!datos}>
          Crear mi cuenta
        </Button>
      </form>
      <div className="mt-2 flex flex-wrap justify-center gap-x-4">
        <Link href="/registro" className={ENLACE_ACCESO}>
          Empezar otra vez
        </Link>
        <Link href="/login" className={ENLACE_ACCESO}>
          Ir al ingreso
        </Link>
      </div>
    </AccesoMarco>
  );
}
