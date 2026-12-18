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
 * Último paso de quien entra con Facebook por primera vez. Facebook no dice si su correo está verificado, así que se pide el
 * correo (ya escrito si Facebook lo dio) y el nombre del negocio, y se manda un código de 6 números a ese buzón. Con el código
 * se crea la cuenta, o se entra a la que ya tenga ese correo. Nunca se une una cuenta solo por el correo.
 */
export function FacebookConfirmar() {
  const router = useRouter();
  const llave = useLlaveDelEnlace();
  const [paso, setPaso] = useState<"datos" | "codigo">("datos");
  const [cargado, setCargado] = useState(false);
  const [correo, setCorreo] = useState("");
  const [negocio, setNegocio] = useState("");
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [vencido, setVencido] = useState(false);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!llave) return;
    let vigente = true;
    authService
      .facebookPending(llave)
      .then((d) => {
        if (!vigente) return;
        setCorreo(d.email ?? "");
        setNegocio(d.name);
        setCargado(true);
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

  const pedirCodigo = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = correo.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Escribe un correo válido.");
    if (negocio.trim().length < 2) return setError("Escribe el nombre de tu negocio.");
    setCargando(true);
    setError(null);
    try {
      await authService.facebookCode(llave ?? "", email, negocio.trim());
      setPaso("codigo");
      setCodigo("");
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setCargando(false);
    }
  };

  const confirmar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(codigo)) return setError("El código tiene 6 números.");
    setCargando(true);
    setError(null);
    try {
      entrarACuentaNueva(await authService.facebookConfirm(llave ?? "", codigo), (ruta) => router.replace(ruta));
    } catch (e) {
      setError(mensajeDeError(e));
      setCargando(false);
    }
  };

  const sinEnlace = llave === "" || vencido;
  const enCodigo = paso === "codigo";
  return (
    <AccesoMarco
      conRedzy
      titulo={enCodigo ? "Revisa tu correo" : "Un último paso"}
      subtitulo={
        enCodigo ? (
          <>
            Te mandamos un código de 6 números a <strong className="break-all">{correo.trim()}</strong>.
          </>
        ) : (
          "Confirma tu correo y dinos cómo se llama tu negocio."
        )
      }
    >
      {enCodigo ? (
        <form onSubmit={confirmar} noValidate className="space-y-3 text-left">
          <Field label="Código de 6 números" hint="Vale 10 minutos. Mira también en spam.">
            <Input
              type="text"
              aria-label="Código de 6 números"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              enterKeyHint="go"
              maxLength={6}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className={`${CAMPO_ACCESO} text-center tracking-[0.4em]`}
            />
          </Field>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <Button type="submit" variant="primary" size="lg" className={BOTON_ACCESO} loading={cargando}>
            Entrar
          </Button>
          <button
            type="button"
            onClick={() => {
              setPaso("datos");
              setError(null);
            }}
            className={`${ENLACE_ACCESO} w-full`}
          >
            Cambiar el correo o pedir otro código
          </button>
        </form>
      ) : (
        <form onSubmit={pedirCodigo} noValidate className="space-y-3 text-left">
          <Field label="Correo">
            <Input
              type="email"
              aria-label="Correo"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              enterKeyHint="next"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              disabled={!cargado}
              className={CAMPO_ACCESO}
            />
          </Field>
          <Field label="Nombre del negocio" hint="Lo puedes cambiar después en Ajustes. Si ya tienes cuenta con este correo, entras a ella.">
            <Input
              type="text"
              aria-label="Nombre del negocio"
              autoComplete="organization"
              enterKeyHint="go"
              maxLength={80}
              value={negocio}
              onChange={(e) => setNegocio(e.target.value)}
              disabled={!cargado}
              className={CAMPO_ACCESO}
            />
          </Field>
          {sinEnlace && !error ? <p role="alert" className="text-sm text-danger">Este enlace está incompleto. Entra con Facebook otra vez.</p> : null}
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <Button type="submit" variant="primary" size="lg" className={BOTON_ACCESO} loading={cargando} disabled={!cargado}>
            Enviarme el código
          </Button>
        </form>
      )}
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
