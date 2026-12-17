"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Card, Skeleton } from "@/components/ui/primitives";
import { useBiblioteca, useTemplates } from "@/features/inbox/hooks/use-inbox";
import { enLista } from "@/features/inbox/lib/plantillas";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { useAlRechazarPermiso } from "../hooks/use-broadcasts";
import { useOpcionesDeAudiencia } from "../hooks/use-opciones-audiencia";
import { useCrearDifusion, useVistaPrevia } from "../hooks/use-nueva-difusion";
import { audienciaDe, BORRADOR_VACIO, canalesDeEnvio, claveDePlantilla, definicionDe, faltasDeDatos, hayDatos, hayFechaInvalida, huecosConColumna, instanteEnColombia, plantillasDelCanal, reconciliarOrigenes, type Borrador } from "../lib/borrador";
import { errorDeEnvio } from "../lib/errores";
import { PasoAudiencia } from "./paso-audiencia";
import { PasoDatos } from "./paso-datos";
import { PasoPlantilla } from "./paso-plantilla";
import { PasoRevisar } from "./paso-revisar";

const PASOS = [
  { nombre: "Plantilla", titulo: "Plantilla" },
  { nombre: "Datos", titulo: "Datos de la plantilla" },
  { nombre: "Audiencia", titulo: "Audiencia" },
  { nombre: "Revisar y enviar", titulo: "Revisar y enviar" },
] as const;

const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);

/**
 * Asistente de cuatro pasos. No hay borradores: todo vive en esta pantalla y no se guarda nada (ni en el servidor ni en
 * el navegador) hasta que se envía o se programa.
 */
export function AsistenteDifusion() {
  // Al cambiar de cuenta empieza todo de cero: ni los filtros ni la plantilla de la otra cuenta sirven en esta.
  const cuenta = useActiveAccount()?.id;
  return <Asistente key={cuenta ?? "sin-cuenta"} />;
}

function Asistente() {
  const router = useRouter();
  const [paso, setPaso] = useState(0);
  // Redzy deja la difusión con el nombre y la audiencia ya puestos (D1): se leen de la dirección una sola vez, al abrir.
  const enlace = useSearchParams();
  const [b, setB] = useState<Borrador>(() => {
    const etiqueta = enlace.get("etiqueta");
    return { ...BORRADOR_VACIO, name: enlace.get("nombre")?.slice(0, 80) ?? "", tagIds: etiqueta ? [etiqueta] : [] };
  });
  // La casilla vale solo para la difusión que se tenía a la vista al marcarla: si cambia algo, hay que volver a marcarla.
  const [marcada, setMarcada] = useState<string | null>(null);
  const [filtroQuitado, setFiltroQuitado] = useState(false);
  const [avisoDeCasilla, setAvisoDeCasilla] = useState(false);
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("");
  const [errorDeHora, setErrorDeHora] = useState<string | null>(null);
  const [errorDeEnvio_, setErrorDeEnvio] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  // Subida o confirmación del archivo en curso: mientras dura no se avanza, no se retrocede ni se cambia a «todos».
  const [cargaOcupada, setCargaOcupada] = useState(false);
  // El envío falló porque la carga del archivo ya no existe.
  const [envioConCargaPerdida, setEnvioConCargaPerdida] = useState(false);
  const cambiar = useCallback((cambios: Partial<Borrador>) => setB((antes) => ({ ...antes, ...cambios })), []);

  const canales = useChannels();
  const plantillas = useTemplates();
  const canal = canalesDeEnvio(canales.data).find((c) => c.id === b.channelId);
  const plantilla = plantillasDelCanal(plantillas.data, canal).find((t) => claveDePlantilla(t) === b.plantilla);
  const definicion = useMemo(() => definicionDe(b, plantilla), [b, plantilla]);
  const biblioteca = useBiblioteca(!!plantilla?.structure.headerMedia && !!b.archivoId);
  const archivo = biblioteca.data?.find((a) => a.id === b.archivoId) ?? null;
  const firmaDeDefinicion = useMemo(() => JSON.stringify(definicion), [definicion]);
  const consentimiento = marcada !== null && marcada === firmaDeDefinicion;
  const setConsentimiento = (v: boolean) => setMarcada(v ? firmaDeDefinicion : null);
  const opciones = useOpcionesDeAudiencia();
  const vistaPrevia = useVistaPrevia(definicion, paso >= 2);
  const crear = useCrearDifusion();
  const alRechazar = useAlRechazarPermiso();

  // Un filtro guardado en la pantalla que ya no existe (etiqueta borrada, responsable desactivado) se quita, y se avisa.
  const { cargando: cargandoOpciones, error: falloOpciones, opciones: lista } = opciones;
  // Se ajusta al pintar (sin esperar a un efecto), para que ni un cuadro salga con un filtro que no existe.
  if (!cargandoOpciones && !falloOpciones) {
    const vigentes = (ids: string[], l: { id: string }[]) => ids.filter((id) => l.some((o) => o.id === id));
    const nuevos = { tagIds: vigentes(b.tagIds, lista.etiquetas), stageIds: vigentes(b.stageIds, lista.etapas), ownerIds: vigentes(b.ownerIds, lista.responsables), channelIds: vigentes(b.channelIds, lista.numeros) };
    if (nuevos.tagIds.length !== b.tagIds.length || nuevos.stageIds.length !== b.stageIds.length || nuevos.ownerIds.length !== b.ownerIds.length || nuevos.channelIds.length !== b.channelIds.length) {
      setB({ ...b, ...nuevos });
      setFiltroQuitado(true);
    }
  }

  // Una llave por definición enviada: la misma si se repite igual (red caída, doble pulsación), nueva si cambia algo.
  const llave = useRef<{ firma: string; key: string } | null>(null);
  const enviando = useRef(false);
  const terminado = useRef(false);

  const conDatos = hayDatos(b);
  useEffect(() => {
    if (!conDatos) return;
    const avisar = (e: BeforeUnloadEvent) => {
      if (terminado.current) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [conDatos]);

  if (canales.isPending || plantillas.isPending) return <div role="status" aria-label="Cargando"><Skeleton className="h-64 rounded-2xl" /></div>;

  const faltas1 = [...(b.name.trim() ? [] : ["el nombre de la difusión"]), ...(b.channelId ? [] : ["el número de WhatsApp"]), ...(plantilla ? [] : ["la plantilla"])];
  const faltas2 = plantilla ? faltasDeDatos(plantilla, b) : [];
  const tieneAudiencia = !!audienciaDe(b);
  const conColumna = plantilla && b.modo === "TODOS" ? huecosConColumna(plantilla, b) : [];
  const faltas3 = hayFechaInvalida(b) ? ["revisar la fecha del filtro"] : cargaOcupada ? ["esperar a que termine de subir o confirmar el archivo"] : conColumna.length ? [`cambiar ${conColumna.length === 1 ? `el dato «${conColumna[0]}»` : `los datos ${conColumna.map((h) => `«${h}»`).join(", ")}`} (sale${conColumna.length === 1 ? "" : "n"} de una columna del archivo) o volver a «Con filtros»`] : faltas2.length ? faltas2 : b.modo === "FILTROS" && b.lectura ? ["confirmar el archivo (o quitarlo)"] : !tieneAudiencia ? ["elegir al menos un filtro, subir un archivo o elegir «Todos los contactos»"] : !vistaPrevia.listo || !vistaPrevia.data ? ["contar los contactos"] : [];
  const faltas = [faltas1, faltas2, faltas3][paso] ?? [];
  const puedeSeguir = faltas.length === 0 && (paso !== 0 || !!plantilla);

  /** La carga del archivo ya no existe: se quita (sin llamar al servidor, ya no hay nada que descartar) y se vuelve a la audiencia para subirlo otra vez. */
  const quitarArchivoPerdido = () => {
    setB((antes) => ({ ...antes, lectura: null, archivo: null, origenes: reconciliarOrigenes(antes.origenes, null) }));
    setErrorDeEnvio(null);
    setEnvioConCargaPerdida(false);
    setPaso(2);
  };

  const salir = () => (conDatos ? setSaliendo(true) : router.push("/difusiones"));

  const enviar = (at?: string) => {
    if (enviando.current || !definicion) return;
    const firma = JSON.stringify({ definicion, at: at ?? null });
    if (llave.current?.firma !== firma) llave.current = { firma, key: crypto.randomUUID() };
    enviando.current = true;
    setErrorDeEnvio(null);
    setEnvioConCargaPerdida(false);
    crear.mutate(
      { ...definicion, consent: true, requestKey: llave.current.key, ...(at ? { at } : {}) },
      {
        onSuccess: () => {
          terminado.current = true;
          toast.success(at ? "Difusión programada" : "Difusión enviada");
          router.push("/difusiones");
        },
        onError: (e) => {
          alRechazar(e);
          const r = errorDeEnvio(e);
          setErrorDeEnvio(r.texto);
          setEnvioConCargaPerdida(!!r.cargaPerdida);
          setConfirmando(false);
          if (r.nuevaLlave) llave.current = null;
        },
        onSettled: () => {
          enviando.current = false;
        },
      },
    );
  };

  const alEnviarAhora = () => {
    setErrorDeEnvio(null);
    if (!consentimiento) return setAvisoDeCasilla(true);
    setConfirmando(true);
  };

  const alProgramar = () => {
    setErrorDeEnvio(null);
    if (!consentimiento) return setAvisoDeCasilla(true);
    const at = fecha && hora ? instanteEnColombia(fecha, hora) : null;
    if (!at) return setErrorDeHora("Elige la fecha y la hora para programar la difusión.");
    // Si es el mismo envío que ya se intentó (la misma llave), que decida el servidor: pudo haber quedado registrado.
    const repite = llave.current?.firma === JSON.stringify({ definicion, at });
    if (!repite && new Date(at).getTime() <= Date.now()) return setErrorDeHora("Esa fecha y hora ya pasó. Elige una futura.");
    setErrorDeHora(null);
    enviar(at);
  };

  const vista = vistaPrevia.listo ? vistaPrevia.data : undefined;
  const destinatarios = vista?.recipients ?? 0;

  return (
    <div className="space-y-5">
      <ol aria-label="Pasos" className="flex flex-wrap items-center gap-x-2 gap-y-2">
        {PASOS.map((p, i) => (
          <li key={p.nombre} aria-current={i === paso ? "step" : undefined} className={`flex items-center gap-2 text-[13px] ${i === paso ? "font-semibold text-foreground" : "text-muted"}`}>
            <span aria-hidden className={`grid size-6 place-items-center rounded-full text-[12px] font-semibold ${i === paso ? "bg-brand text-brand-foreground" : i < paso ? "bg-brand-soft text-brand" : "bg-surface-2"}`}>
              {i + 1}
            </span>
            <span className={i === paso ? "" : "hidden sm:inline"}>{p.nombre}</span>
            {i < PASOS.length - 1 ? <span aria-hidden className="mx-1 hidden h-px w-6 bg-border sm:block" /> : null}
          </li>
        ))}
      </ol>

      {filtroQuitado ? <Aviso>Quitamos un filtro que ya no existe. Revisa la audiencia antes de enviar.</Aviso> : null}

      <Card className="space-y-5 p-4 md:p-6">
        <h2 className="font-display text-lg font-bold">{PASOS[paso].titulo}</h2>
        {paso === 0 ? <PasoPlantilla borrador={b} onCambio={cambiar} /> : null}
        {paso === 1 && plantilla ? <PasoDatos plantilla={plantilla} borrador={b} onCambio={cambiar} /> : null}
        {paso === 2 ? <PasoAudiencia borrador={b} onCambio={cambiar} vista={vista} calculando={vistaPrevia.calculando} error={vistaPrevia.error} onReintentar={vistaPrevia.reintentar} hayFiltros={tieneAudiencia} ocupado={cargaOcupada} onOcupado={setCargaOcupada} huecosConColumna={conColumna} onQuitarArchivo={quitarArchivoPerdido} /> : null}
        {paso === 3 && plantilla && canal ? (
          <PasoRevisar
            borrador={b}
            plantilla={plantilla}
            nombreDelCanal={canal.name}
            archivo={archivo}
            vista={vista}
            calculando={vistaPrevia.calculando}
            error={vistaPrevia.error}
            onReintentar={vistaPrevia.reintentar}
            consentimiento={consentimiento}
            onConsentimiento={(v) => {
              setConsentimiento(v);
              if (v) setAvisoDeCasilla(false);
            }}
            avisoDeCasilla={avisoDeCasilla}
            fecha={fecha}
            hora={hora}
            onFecha={(v) => {
              setFecha(v);
              setErrorDeHora(null);
            }}
            onHora={(v) => {
              setHora(v);
              setErrorDeHora(null);
            }}
            errorDeEnvio={errorDeEnvio_}
            cargaPerdida={envioConCargaPerdida}
            onQuitarArchivo={quitarArchivoPerdido}
            errorDeHora={errorDeHora}
            enviando={crear.isPending}
            onEnviarAhora={alEnviarAhora}
            onProgramar={alProgramar}
          />
        ) : null}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="ghost" onClick={salir} disabled={crear.isPending}>
          Cancelar
        </Button>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2">
          {paso < 3 && faltas.length ? (
            <p id="falta-para-seguir" className="min-w-0 text-[12.5px] break-words text-muted">
              Falta: {enLista(faltas)}
            </p>
          ) : null}
          <Button type="button" variant="secondary" disabled={paso === 0 || crear.isPending || cargaOcupada} onClick={() => setPaso(paso - 1)}>
            Atrás
          </Button>
          {paso < 3 ? (
            <Button type="button" variant="primary" disabled={!puedeSeguir} aria-describedby={faltas.length ? "falta-para-seguir" : undefined} onClick={() => setPaso(paso + 1)}>
              Siguiente
            </Button>
          ) : null}
        </div>
      </div>

      <Dialog
        open={confirmando}
        onOpenChange={(abierto) => !abierto && !crear.isPending && setConfirmando(false)}
        title={`¿Enviar ahora a ${entero(destinatarios)} ${destinatarios === 1 ? "persona" : "personas"}?`}
        description="Los mensajes empiezan a salir enseguida. Podrás cancelar lo que falte, pero lo que ya salió no se puede recoger."
        footer={
          <>
            <Button variant="ghost" disabled={crear.isPending} onClick={() => setConfirmando(false)}>
              Volver
            </Button>
            <Button variant="primary" loading={crear.isPending} onClick={() => enviar()}>
              Sí, enviar ahora
            </Button>
          </>
        }
      />

      <Dialog
        open={saliendo}
        onOpenChange={setSaliendo}
        title="¿Salir sin enviar?"
        description="Esta difusión no se guarda: si sales ahora, tendrás que empezar de nuevo."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaliendo(false)}>
              Seguir editando
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                terminado.current = true;
                router.push("/difusiones");
              }}
            >
              Salir sin guardar
            </Button>
          </>
        }
      />
    </div>
  );
}
