"use client";

import { useRef, useState, type ReactNode } from "react";
import { BookmarkPlus, Check, ExternalLink, LocateFixed, MapPin, Search, SendHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { Field, Input } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useBuscarDireccion, useGestionarLugares, useLugaresGuardados, useSendMessage } from "../hooks/use-inbox";
import type { CandidatoDeDireccion, LugarGuardado } from "../types";
import { enlaceDeMapa, motivoDeFalloDeGps, mapaIncrustado, ubicacionParaEnviar, type Coordenadas } from "../lib/ubicacion";

/** Mini mapa con el pin rojo y el enlace para abrirlo grande. */
function MiniMapa({ punto, titulo }: { punto: Coordenadas; titulo: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <iframe title={titulo} src={mapaIncrustado(punto)} loading="lazy" referrerPolicy="no-referrer" className="block h-44 w-full border-0" />
      <a href={enlaceDeMapa(punto)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 bg-surface-2 px-3 py-2 text-[13px] text-info hover:underline">
        <ExternalLink className="size-3.5" /> Ver en el mapa
      </a>
    </div>
  );
}

type Camino = "ubicacion" | "guardados" | "nuevo";

const SIN_RESULTADOS = "No encontré esa dirección. Revisa que tenga calle, número y ciudad.";

/**
 * Enviar un lugar del mapa por tres caminos claros: «Mi ubicación» (el GPS del navegador, la primera opción), «Lugares guardados»
 * (se elige uno de la cuenta) y «Lugar nuevo» (se escribe dirección y ciudad y el servidor calcula el punto con Google Maps).
 * Nadie escribe ni ve coordenadas. Si el mapa solo ubicó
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

  const [camino, setCamino] = useState<Camino>("ubicacion");
  const [gps, setGps] = useState<Coordenadas | null>(null);
  const [buscandoGps, setBuscandoGps] = useState(false);
  const [avisoDeGps, setAvisoDeGps] = useState<string | null>(null);
  const [lugarId, setLugarId] = useState<string | null>(null);
  const [direccion, setDireccion] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [nombre, setNombre] = useState("");
  const [nombreGps, setNombreGps] = useState("");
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
    setCamino("ubicacion");
    setGps(null);
    setBuscandoGps(false);
    setAvisoDeGps(null);
    setLugarId(null);
    setDireccion("");
    setCiudad("");
    setNombre("");
    setNombreGps("");
  };
  const cambiarApertura = (v: boolean) => {
    if (!v) limpiar();
    onOpenChange(v);
  };

  const lugar = lugares?.find((l) => l.id === lugarId) ?? null;
  const candidato = candidatos && indice !== null ? candidatos[indice] : null;
  const aproximado = camino === "nuevo" && !!candidato && !candidato.exact;
  const puedeMandar = puedeEnviar && (camino === "ubicacion" ? !!gps : camino === "guardados" ? !!lugar : !!candidato && (!aproximado || confirmado));

  const elegirCamino = (c: Camino) => {
    if (c === camino) return;
    // Lo que sigue en camino (la búsqueda, el aviso de permiso del navegador) no se cancela al mirar otra pestaña: llega y se ve al volver.
    // La posición ya tomada sí se descarta al salir: «actual» no puede ser la de hace media hora.
    if (camino === "ubicacion") {
      setGps(null);
      setAvisoDeGps(null);
      setNombreGps("");
    }
    setCamino(c);
  };

  const usarMiUbicacion = () => {
    setAvisoDeGps(null);
    setGps(null);
    if (!navigator.geolocation) return setAvisoDeGps(motivoDeFalloDeGps(undefined));
    setBuscandoGps(true);
    const mia = ++busqueda.current;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (mia !== busqueda.current) return;
        setBuscandoGps(false);
        setGps({ latitude: p.coords.latitude, longitude: p.coords.longitude });
      },
      (e) => {
        if (mia !== busqueda.current) return;
        setBuscandoGps(false);
        setAvisoDeGps(motivoDeFalloDeGps(e.code));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  };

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
    const datos =
      camino === "ubicacion" && gps
        ? ubicacionParaEnviar(gps, nombreGps, "")
        : camino === "guardados" && lugar
          ? ubicacionParaEnviar(lugar, lugar.name, lugar.address ?? "")
          : camino === "nuevo" && candidato
            ? ubicacionParaEnviar(candidato, nombre, candidato.address)
            : null;
    if (!datos) return;
    enviar.mutate({ type: "LOCATION", ...datos, clientId: crypto.randomUUID() }, { onSuccess: () => cambiarApertura(false) });
  };

  const guardarUbicacionActual = () => {
    if (!gps || !nombreGps.trim()) return;
    gestionar.guardar.mutate({ name: nombreGps.trim(), latitude: gps.latitude, longitude: gps.longitude });
  };

  const guardarLugar = () => {
    if (!candidato || !nombre.trim()) return;
    gestionar.guardar.mutate({ name: nombre.trim(), latitude: candidato.latitude, longitude: candidato.longitude, address: candidato.address });
  };

  const puedeBuscar = direccion.trim().length >= 3 && ciudad.trim().length >= 2 && !buscar.isPending;
  const COLOR_DE_TAB: Record<Camino, string> = {
    ubicacion: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    guardados: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    nuevo: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  };
  const tab = (id: Camino, texto: string, icono: ReactNode) => (
    <button
      type="button"
      role="tab"
      id={`tab-ubicacion-${id}`}
      aria-selected={camino === id}
      aria-controls={`panel-ubicacion-${id}`}
      onClick={() => elegirCamino(id)}
      className={cn(
        "flex flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 px-1.5 py-2.5 text-center text-[12px] font-semibold leading-tight transition sm:text-[13px]",
        camino === id ? "border-brand bg-brand-soft text-brand shadow-sm" : "border-border bg-surface text-foreground hover:border-foreground/30 hover:bg-surface-2",
      )}
    >
      <span aria-hidden className={cn("grid size-9 place-items-center rounded-full transition", camino === id ? "bg-brand text-brand-foreground" : COLOR_DE_TAB[id])}>
        {icono}
      </span>
      {texto}
    </button>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={cambiarApertura}
      className="max-w-md"
      title="Enviar ubicación"
      description="Comparte dónde estás, elige un lugar guardado o busca uno nuevo escribiendo su dirección y ciudad."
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
        <div role="tablist" aria-label="Qué lugar enviar" className="grid grid-cols-3 gap-2">
          {tab("ubicacion", "Mi ubicación", <LocateFixed className="size-[18px] shrink-0" />)}
          {tab("guardados", "Lugares guardados", <MapPin className="size-[18px] shrink-0" />)}
          {tab("nuevo", "Lugar nuevo", <Search className="size-[18px] shrink-0" />)}
        </div>

        {camino === "ubicacion" ? (
          <div role="tabpanel" id="panel-ubicacion-ubicacion" aria-labelledby="tab-ubicacion-ubicacion" className="space-y-3">
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface-2/70 px-4 py-4 text-center">
              <span aria-hidden className="grid size-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <LocateFixed className="size-7" />
              </span>
              <p className="max-w-xs text-[13px] text-muted">Comparte el lugar donde estás ahora. El navegador te pedirá permiso para ver tu ubicación.</p>
            </div>
            <Button type="button" variant="secondary" onClick={usarMiUbicacion} disabled={buscandoGps} loading={buscandoGps} className="w-full border border-border">
              {!buscandoGps ? <LocateFixed /> : null} {buscandoGps ? "Buscando tu ubicación…" : "Usar mi ubicación actual"}
            </Button>
            {avisoDeGps ? (
              <p role="alert" className="text-[13px] text-danger">
                {avisoDeGps}
              </p>
            ) : null}
            {gps ? (
              <div className="space-y-3">
                <MiniMapa punto={gps} titulo="Tu ubicación en el mapa" />
                <Field label="Nombre del lugar (opcional)">
                  <Input aria-label="Nombre del lugar (opcional)" value={nombreGps} onChange={(e) => setNombreGps(e.target.value)} maxLength={60} placeholder="Estoy aquí" autoComplete="off" />
                </Field>
                {puedeGestionar ? (
                  <Button type="button" variant="ghost" onClick={guardarUbicacionActual} disabled={!nombreGps.trim() || gestionar.guardar.isPending} loading={gestionar.guardar.isPending} title={nombreGps.trim() ? undefined : "Escribe un nombre para guardarla"}>
                    {!gestionar.guardar.isPending ? <BookmarkPlus /> : null} Guardar esta ubicación
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {camino === "ubicacion" ? null : camino === "guardados" ? (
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
                      className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl border-2 px-2.5 py-2 text-left transition", lugarId === l.id ? "border-brand bg-brand-soft" : "border-transparent hover:bg-surface-2")}
                    >
                      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                        <MapPin className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-medium">{l.name}</span>
                        {l.address ? <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-[12px] text-muted">{l.address}</span> : null}
                      </span>
                      {lugarId === l.id ? <Check aria-hidden className="size-4 shrink-0 text-brand" strokeWidth={3} /> : null}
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
            {lugar ? <MiniMapa punto={lugar} titulo="El lugar guardado en el mapa" /> : null}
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
                  <li key={`${c.latitude},${c.longitude},${i}`} className={cn("rounded-xl border-2 px-3 py-2.5 transition", indice === i ? "border-brand bg-brand-soft" : "border-border")}>
                    <button type="button" onClick={() => { setIndice(i); setConfirmado(false); }} aria-pressed={indice === i} aria-label={`Elegir ${c.address}`} className="block w-full text-left text-[13px] font-medium">
                      {c.address}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {candidato ? <MiniMapa punto={candidato} titulo="El lugar elegido en el mapa" /> : null}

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
