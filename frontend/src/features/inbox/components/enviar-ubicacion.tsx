"use client";

import { useRef, useState } from "react";
import { ExternalLink, LocateFixed, SendHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Field, Input } from "@/components/ui/primitives";
import { useSendMessage } from "../hooks/use-inbox";
import { enlaceDeMapa, interpretarCoordenadas, motivoDeFalloDeGps, ubicacionParaEnviar } from "../lib/ubicacion";

/**
 * Enviar un lugar del mapa. Se puede usar la ubicación de quien escribe (el navegador pide permiso) o pegar las coordenadas
 * de cualquier lugar: lo que copia Google Maps con clic derecho, o su enlace. El nombre y la dirección son opcionales y
 * salen en el mensaje junto al mapa.
 */
export function EnviarUbicacion({ conversationId, open, onOpenChange, puedeEnviar }: { conversationId: string; open: boolean; onOpenChange: (v: boolean) => void; puedeEnviar: boolean }) {
  const enviar = useSendMessage(conversationId);
  const [coordenadas, setCoordenadas] = useState("");
  const [nombre, setNombre] = useState("");
  const [direccion, setDireccion] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [avisoDeGps, setAvisoDeGps] = useState<string | null>(null);

  const posicion = interpretarCoordenadas(coordenadas);
  const noSeEntiende = coordenadas.trim() !== "" && !posicion;

  // Cada búsqueda lleva un número; cerrar el diálogo invalida las que siguen en camino para que no rellenen un diálogo ya cerrado.
  const busqueda = useRef(0);

  const limpiar = () => {
    busqueda.current += 1;
    setCoordenadas("");
    setNombre("");
    setDireccion("");
    setAvisoDeGps(null);
    setBuscando(false);
  };
  const cambiarApertura = (v: boolean) => {
    if (!v) limpiar();
    onOpenChange(v);
  };

  const usarMiUbicacion = () => {
    setAvisoDeGps(null);
    if (!navigator.geolocation) return setAvisoDeGps(motivoDeFalloDeGps(undefined));
    setBuscando(true);
    const mia = ++busqueda.current;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (mia !== busqueda.current) return;
        setBuscando(false);
        // Seis decimales son unos 10 cm: de sobra, y se lee bien en el campo.
        setCoordenadas(`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`);
      },
      (e) => {
        if (mia !== busqueda.current) return;
        setBuscando(false);
        setAvisoDeGps(motivoDeFalloDeGps(e.code));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const mandar = () => {
    if (!posicion || !puedeEnviar) return;
    enviar.mutate(
      { type: "LOCATION", ...ubicacionParaEnviar(posicion, nombre, direccion), clientId: crypto.randomUUID() },
      { onSuccess: () => cambiarApertura(false) },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={cambiarApertura}
      className="max-w-md"
      title="Enviar ubicación"
      description="Manda un lugar en el mapa. Usa tu ubicación o pega las coordenadas de otro sitio."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="ghost" onClick={() => cambiarApertura(false)} disabled={enviar.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={mandar} disabled={!posicion || !puedeEnviar || enviar.isPending} loading={enviar.isPending}>
            {!enviar.isPending ? <SendHorizontal /> : null} Enviar ubicación
          </Button>
        </div>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          mandar();
        }}
      >
        {!puedeEnviar ? <p className="rounded-lg bg-warning/10 px-3 py-2 text-[13px] text-foreground">Ahora no se puede enviar a este chat: la ventana de 24 h cerró o el canal no está disponible.</p> : null}
        <Button type="button" variant="secondary" onClick={usarMiUbicacion} disabled={buscando} loading={buscando} className="w-full">
          {!buscando ? <LocateFixed /> : null} {buscando ? "Buscando tu ubicación…" : "Usar mi ubicación actual"}
        </Button>
        {avisoDeGps ? (
          <p role="alert" className="text-[13px] text-danger">
            {avisoDeGps}
          </p>
        ) : null}
        <Field label="Coordenadas" hint="En Google Maps, clic derecho sobre el lugar y toca los números para copiarlos. También sirve el enlace del lugar.">
          <Input aria-label="Coordenadas" value={coordenadas} onChange={(e) => setCoordenadas(e.target.value)} placeholder="4.6533, -74.0836" inputMode="text" autoComplete="off" aria-invalid={noSeEntiende} />
        </Field>
        {noSeEntiende ? (
          <p role="alert" className="text-[13px] text-danger">
            No entendí esas coordenadas. Deben ser dos números, como 4.6533, -74.0836.
          </p>
        ) : null}
        {posicion ? (
          <a href={enlaceDeMapa(posicion)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[13px] text-info hover:underline">
            <ExternalLink className="size-3.5" /> Ver en el mapa
          </a>
        ) : null}
        <Field label="Nombre del lugar (opcional)">
          <Input aria-label="Nombre del lugar (opcional)" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={200} placeholder="Oficina Redzilla" autoComplete="off" />
        </Field>
        <Field label="Dirección (opcional)">
          <Input aria-label="Dirección (opcional)" value={direccion} onChange={(e) => setDireccion(e.target.value)} maxLength={500} placeholder="Calle 1 # 2-3, Bogotá" autoComplete="off" />
        </Field>
      </form>
    </Dialog>
  );
}
