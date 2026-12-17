"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Input, Skeleton } from "@/components/ui/primitives";
import { useNumeroDeAsistencia, useSoporteMutations } from "../hooks/use-soporte-admin";

const soloDigitos = (v: string) => v.replace(/[\s()+-]/g, "");
const esValido = (v: string) => v === "" || /^\d{8,15}$/.test(soloDigitos(v));

/** El WhatsApp al que escriben los clientes pidiendo ayuda. Vacío = vuelve al número del servidor. */
export function NumeroDeAsistencia() {
  const { data, isLoading } = useNumeroDeAsistencia();
  const { guardarNumero } = useSoporteMutations();
  // Lo que la persona escribió; mientras no escriba nada se muestra el número guardado.
  const [escrito, setEscrito] = useState<string | null>(null);
  const valor = escrito ?? data?.numero ?? "";
  const valido = esValido(valor.trim());
  const cambio = soloDigitos(valor.trim()) !== (data?.numero ?? "");

  return (
    <Card>
      <CardHeader title="Número de WhatsApp de asistencia" description="Es el número al que escribe el cliente desde «Ayuda», el ingreso, su perfil y el pago. Con el campo vacío se usa el del servidor." />
      <form
        className="grid gap-2 px-5 pt-4 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (valido && cambio) guardarNumero.mutate(soloDigitos(valor.trim()), { onSuccess: () => setEscrito(null) });
        }}
      >
        {isLoading ? (
          <Skeleton className="h-11 w-full" />
        ) : (
          <>
            <label htmlFor="numero-asistencia" className="text-[13px] font-medium">
              Número con indicativo de país, solo dígitos (por ejemplo 573001112233)
            </label>
            <Input id="numero-asistencia" type="tel" inputMode="tel" autoComplete="off" className="h-11 text-base" placeholder="573001112233" aria-invalid={!valido} value={valor} onChange={(e) => setEscrito(e.currentTarget.value)} />
            {!valido ? <p className="text-[13px] text-danger">El número debe tener de 8 a 15 dígitos.</p> : null}
            <Button type="submit" variant="primary" className="min-h-11 sm:w-fit" disabled={!valido || !cambio} loading={guardarNumero.isPending}>
              Guardar número
            </Button>
          </>
        )}
      </form>
    </Card>
  );
}
