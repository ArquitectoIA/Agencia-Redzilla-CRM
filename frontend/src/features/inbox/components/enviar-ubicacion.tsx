"use client";

import { useRef, useState } from "react";
import { BookmarkPlus, ExternalLink, MapPin, Search, SendHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Field, Input } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useBuscarDireccion, useGestionarLugares, useLugaresGuardados, useSendMessage } from "../hooks/use-inbox";
import type { CandidatoDeDireccion, LugarGuardado } from "../types";
import { enlaceDeMapa, ubicacionParaEnviar } from "../lib/ubicacion";

type Camino = "guardados" | "nuevo";

const SIN_RESULTADOS = "No encontré esa dirección. Revisa que tenga calle, número y ciudad.";

/**
 * Enviar un lugar del mapa por dos caminos claros: «Lugares guardados» (se elige uno de la cuenta) y «Lugar nuevo» (se escribe
 * dirección y ciudad y el servidor calcula el punto con Google Maps). Nadie escribe ni ve coordenadas. Si el mapa solo ubicó
 * la zona, se avisa y el envío pide confirmar. Dueño, administrador y gerente también guardan el lugar encontrado y borran
 * los guardados; los demás solo los usan.
 */
export function EnviarUbicacion({ conversationId, open, onOpenChange, puedeEnviar }: { conversationId: string; open: boolean; onOpenChange: (v: boolean) => void; puedeEnviar: boolean }) {
  const enviar = useSendMessage(conversationId);
  const rol = useActiveAccount()?.role;
  const puedeGestionar = !!rol && ["OWNER", "ADMIN", "MANAGER"].includes(rol);
  const { data: lugares } = useLugaresGuardados(open);
  const gestionar = useGestionarLugares();
  const buscar = useBuscarDireccion();

  const [camino, setCamino] = useState<Camino>("guardados");
  const [lugarId, setLugarId] = useState<string | null>(null);
  const [direccion, setDireccion] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [nombre, setNombre] = useState("");
  const [candidatos, setCandidatos] = useState<CandidatoDeDireccion[] | null>(null);
  const [indice, setIndice] = useState<number | null>(null);
  const [confirmado, setConfirmado] = useState(false);

  // Cada búsqueda lleva un número; cerrar el diálogo o escribir otra cosa invalida las que siguen en camino.
  const busqueda = useRef(0);

  const olvidarResultado = () => {
    busqueda.current += 1;
    buscar.reset();
    setCandidatos(null);
    setIndice(null);
    setConfirmado(false);
  };
  const limpiar = () => {
    olvidarResultado();
    setCamino("guardados");
    setLugarId(null);
    setDireccion("");
    setCiudad("");
    setNombre("");
  };
  const cambiarApertura = (v: boolean) => {
    if (!v) limpiar();
    onOpenChange(v);
  };

  const lugar = lugares?.find((l) => l.id === lugarId) ?? null;
  const candidato = candidatos && indice !== null ? candidatos[indice] : null;
  const aproximado = camino === "nuevo" && !!candidato && !candidato.exact;
  const puedeMandar = puedeEnviar && (camino === "guardados" ? !!lugar : !!candidato && (!aproximado || confirmado));

  const buscarEnElMapa = () => {
    const address = direccion.trim();
    const city = ciudad.trim();
    if (address.length < 3 || city.length < 2) return;
    olvidarResultado();
    const mia = busqueda.current;
    buscar.mutate(
      { address, city },
      {
        onSuccess: (r) => {
          if (mia !== busqueda.current) return;
          setCandidatos(r);
          setIndice(r.length === 1 ? 0 : null);
        },
      },
    );
  };

  const mandar = () => {
    if (!puedeMandar) return;
    const datos = camino === "guardados" && lugar ? ubicacionParaEnviar(lugar, lugar.name, lugar.address ?? "") : candidato ? ubicacionParaEnviar(candidato, nombre, candidato.address) : null;
    if (!datos) return;
    enviar.mutate({ type: "LOCATION", ...datos, clientId: crypto.randomUUID() }, { onSuccess: () => cambiarApertura(false) });
  };

  const guardarLugar = () => {
    if (!candidato || !nombre.trim()) return;
    gestionar.guardar.mutate({ name: nombre.trim(), latitude: candidato.latitude, longitude: candidato.longitude, address: candidato.address });
  };

  const puedeBuscar = direccion.trim().length >= 3 && ciudad.trim().length >= 2 && !buscar.isPending;
  const tab = (id: Camino, texto: string) => (
    <button
      type="button"
      role="tab"
      id={`tab-ubicacion-${id}`}
      aria-selected={camino === id}
      aria-controls={`panel-ubicacion-${id}`}
      onClick={() => setCamino(id)}
      className={`flex-1 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${camino === id ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}
    >
      {texto}
    </button>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={cambiarApertura}
      className="max-w-md"
      title="Enviar ubicación"
      description="Elige un lugar guardado o busca uno nuevo escribiendo su dirección y ciudad."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="ghost" onClick={() => cambiarApertura(false)} disabled={enviar.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={mandar} disabled={!puedeMandar || enviar.isPending} loading={enviar.isPending}>
            {!enviar.isPending ? <SendHorizontal /> : null} Enviar ubicación
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {!puedeEnviar ? <p className="rounded-lg bg-warning/10 px-3 py-2 text-[13px] text-foreground">Ahora no se puede enviar a este chat: la ventana de 24 h cerró o el canal no está disponible.</p> : null}
        <div role="tablist" aria-label="Qué lugar enviar" className="flex gap-1 rounded-lg bg-surface-2 p-1">
          {tab("guardados", "Lugares guardados")}
          {tab("nuevo", "Lugar nuevo")}
        </div>

        {camino === "guardados" ? (
          <div role="tabpanel" id="panel-ubicacion-guardados" aria-labelledby="tab-ubicacion-guardados" className="space-y-1.5">
            {lugares && !lugares.length ? <p className="text-[13px] text-muted">Aún no hay lugares guardados{puedeGestionar ? ": busca uno en «Lugar nuevo» y toca «Guardar este lugar»." : "."}</p> : null}
            {lugares?.length ? (
              <ul className="max-h-64 space-y-1 overflow-y-auto">
                {lugares.map((l: LugarGuardado) => (
                  <li key={l.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setLugarId(l.id)}
                      aria-pressed={lugarId === l.id}
                      aria-label={`Usar el lugar ${l.name}`}
                      className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2 ${lugarId === l.id ? "bg-surface-2 ring-1 ring-primary" : ""}`}
                    >
                      <MapPin className="size-4 shrink-0 text-muted" />
                      <span className="min-w-0">
                        <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-medium">{l.name}</span>
                        {l.address ? <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-[12px] text-muted">{l.address}</span> : null}
                      </span>
                    </button>
                    {puedeGestionar ? (
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Borrar el lugar ${l.name}`} onClick={() => gestionar.borrar.mutate(l.id)} disabled={gestionar.borrar.isPending}>
                        <Trash2 />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <div role="tabpanel" id="panel-ubicacion-nuevo" aria-labelledby="tab-ubicacion-nuevo" className="space-y-3">
            {/* Solo los dos campos y el botón de buscar forman el formulario: Enter en el nombre no debe repetir la búsqueda. */}
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (puedeBuscar) buscarEnElMapa();
              }}
            >
            <Field label="Dirección">
              <Input aria-label="Dirección" value={direccion} onChange={(e) => { setDireccion(e.target.value); olvidarResultado(); }} maxLength={200} placeholder="Calle 9 # 22-57" autoComplete="off" />
            </Field>
            <Field label="Ciudad">
              <Input aria-label="Ciudad" value={ciudad} onChange={(e) => { setCiudad(e.target.value); olvidarResultado(); }} maxLength={80} placeholder="Bogotá" autoComplete="off" />
            </Field>
            <Button type="submit" variant="secondary" disabled={!puedeBuscar} loading={buscar.isPending} className="w-full">
              {!buscar.isPending ? <Search /> : null} Buscar en el mapa
            </Button>
            </form>

            {buscar.error ? (
              <p role="alert" className="text-[13px] text-danger">
                {buscar.error.message}
              </p>
            ) : null}
            {candidatos && !candidatos.length ? (
              <p role="alert" className="text-[13px] text-danger">
                {SIN_RESULTADOS}
              </p>
            ) : null}

            {candidatos?.length ? (
              <ul className="space-y-1.5" aria-label="Lo que encontró el mapa">
                {candidatos.map((c, i) => (
                  <li key={`${c.latitude},${c.longitude},${i}`} className={`rounded-lg border px-3 py-2 ${indice === i ? "border-primary bg-surface-2" : "border-border"}`}>
                    <button type="button" onClick={() => { setIndice(i); setConfirmado(false); }} aria-pressed={indice === i} aria-label={`Elegir ${c.address}`} className="block w-full text-left text-[13px] font-medium">
                      {c.address}
                    </button>
                    <a href={enlaceDeMapa(c)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-info hover:underline">
                      <ExternalLink className="size-3.5" /> Ver en el mapa
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}

            {aproximado ? (
              <div className="space-y-1.5 rounded-lg bg-warning/10 px-3 py-2 text-[13px]">
                <p>Solo encontré la zona, no la dirección exacta. El punto puede quedar lejos del lugar.</p>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} /> Entiendo y quiero enviarla igual
                </label>
              </div>
            ) : null}

            {candidato ? (
              <>
                <Field label="Nombre del lugar (opcional)">
                  <Input aria-label="Nombre del lugar (opcional)" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Oficina Redzilla" autoComplete="off" />
                </Field>
                {puedeGestionar ? (
                  <Button type="button" variant="ghost" onClick={guardarLugar} disabled={!nombre.trim() || (aproximado && !confirmado) || gestionar.guardar.isPending} loading={gestionar.guardar.isPending}>
                    {!gestionar.guardar.isPending ? <BookmarkPlus /> : null} Guardar este lugar
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        )}
      </div>
    </Dialog>
  );
}
