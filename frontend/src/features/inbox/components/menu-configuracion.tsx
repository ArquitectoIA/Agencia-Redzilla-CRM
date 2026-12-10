"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, Bell, BellOff, Check, ChevronRight, ImagePlus, LayoutList, Palette, Pipette, Settings, Timer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { COLOR_DE_FONDO_VALIDO, DENSIDADES, FONDOS, useVista, type FondoChat } from "@/features/shell/store/vista.store";
import { usePushPreferences } from "@/features/push/hooks/use-push-preferences";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useAccountSettings } from "@/features/settings/hooks/use-settings";
import { resumenDeTiempos, TiemposDeRespuesta } from "./tiempos-de-respuesta";
import { reducirImagen } from "@/lib/reducir-imagen";
import { cn } from "@/lib/utils";

/** Cómo se ve en miniatura cada fondo (una aproximación del que se pinta detrás de los mensajes). */
const MINIATURAS: Record<(typeof FONDOS)[number]["id"], CSSProperties> = {
  puntos: { backgroundColor: "var(--chat-bg)", backgroundImage: "radial-gradient(rgba(113,113,122,.45) 1px, transparent 1px)", backgroundSize: "7px 7px" },
  liso: { backgroundColor: "var(--chat-bg)" },
  beige: { backgroundColor: "#e9dec7", backgroundImage: "radial-gradient(rgba(138,115,80,.35) 1px, transparent 1px)", backgroundSize: "7px 7px" },
  verde: { backgroundColor: "#d5ebdb", backgroundImage: "radial-gradient(rgba(63,122,85,.35) 1px, transparent 1px)", backgroundSize: "7px 7px" },
  marca: { backgroundColor: "color-mix(in oklab, var(--brand) 14%, var(--chat-bg))" },
  ondas: { backgroundColor: "var(--chat-bg)", backgroundImage: "repeating-radial-gradient(circle at 0 100%, transparent 0 6px, color-mix(in oklab, var(--brand) 30%, transparent) 6px 7px)" },
  cuadricula: { backgroundColor: "var(--chat-bg)", backgroundImage: "linear-gradient(rgba(113,113,122,.35) 1px, transparent 1px), linear-gradient(90deg, rgba(113,113,122,.35) 1px, transparent 1px)", backgroundSize: "8px 8px" },
  diagonales: { backgroundColor: "var(--chat-bg)", backgroundImage: "repeating-linear-gradient(45deg, transparent 0 5px, color-mix(in oklab, var(--brand) 30%, transparent) 5px 6px)" },
};

/** Colores suaves para el fondo del chat; cualquier otro se elige con el selector. */
const COLORES_SUAVES = ["#fef3c7", "#dcfce7", "#dbeafe", "#fce7f3", "#ede9fe", "#ffedd5", "#e7e5e4", "#1f2937"];

/** Una muestra del fondo: cuadrito con su nombre; la elegida lleva borde de la marca y una palomita. */
function Muestra({ nombre, elegida, onClick, estilo, children }: { nombre: string; elegida: boolean; onClick: () => void; estilo?: CSSProperties; children?: ReactNode }) {
  return (
    <button type="button" aria-label={nombre} aria-pressed={elegida} onClick={onClick} className="group flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-lg p-0.5 text-center">
      <span
        style={estilo}
        className={cn("relative grid h-11 w-full place-items-center overflow-hidden rounded-lg border-2 bg-cover bg-center transition group-hover:border-foreground/50", elegida ? "border-brand ring-2 ring-brand/30" : "border-border-input")}
      >
        {children}
        {elegida ? (
          <span aria-hidden className="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-brand text-brand-foreground">
            <Check className="size-3" strokeWidth={4} />
          </span>
        ) : null}
      </span>
      <span className={cn("w-full truncate text-[11px] leading-tight", elegida ? "font-semibold text-foreground" : "text-muted")}>{nombre}</span>
    </button>
  );
}

type Vista = "inicio" | "avisos" | "fondo" | "densidad" | "tiempos";

/** Una fila del menú de la tuerca, como en WhatsApp: ícono, nombre, cómo está ahora y una flecha; al tocarla se abren sus opciones. */
function Opcion({ icono, titulo, detalle, onClick }: { icono: ReactNode; titulo: string; detalle: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition hover:bg-surface-2">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand [&_svg]:size-[18px]">
        {icono}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{titulo}</span>
        <span className="block truncate text-[12px] text-muted">{detalle}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" />
    </button>
  );
}

/**
 * La tuerca de la Bandeja, como el menú de WhatsApp: al tocarla se ven tres botones («Avisos», «Fondo del chat» y «Densidad
 * de la lista») y cada uno lleva a sus opciones, con una flecha para volver. «Avisos» silencia o reactiva el sonido y los
 * avisos de todos los chats de esta persona (los silencios de cada chat se conservan; si no tiene esa preferencia, p. ej. rol
 * observador, no se muestra). «Fondo del chat» ofrece los fondos en miniatura, un color propio o una imagen propia que se
 * puede aclarar u oscurecer. «Densidad de la lista» es compacta, normal o amplia. Lo visual se guarda en este navegador.
 * Con todo silenciado, la tuerca lo avisa con un punto naranja.
 */
export function MenuConfiguracion() {
  const { data: preferencias, change } = usePushPreferences();
  const silencio = preferencias?.items.find((i) => i.key === "silencio");
  const silenciado = silencio?.value === "ON";
  const densidad = useVista((s) => s.densidad);
  const setDensidad = useVista((s) => s.setDensidad);
  const fondo = useVista((s) => s.fondo);
  const setFondo = useVista((s) => s.setFondo);
  const fondoPropio = useVista((s) => s.fondoPropio);
  const setFondoPropio = useVista((s) => s.setFondoPropio);
  const fondoBrillo = useVista((s) => s.fondoBrillo);
  const setFondoBrillo = useVista((s) => s.setFondoBrillo);
  const fondoColor = useVista((s) => s.fondoColor);
  const setFondoColor = useVista((s) => s.setFondoColor);
  // Los tiempos de «Vencidas» son de la cuenta: solo los puede cambiar quien administra (el servidor lo exige también).
  const rol = useActiveAccount()?.role;
  const puedeCambiarTiempos = rol === "OWNER" || rol === "ADMIN";
  const { data: cuenta } = useAccountSettings();
  const selectorDeFondo = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<Vista>("inicio");
  const [abierto, setAbierto] = useState(false);
  const [codigo, setCodigo] = useState(fondoColor);
  const elegirColor = (hex: string) => {
    setCodigo(hex);
    if (COLOR_DE_FONDO_VALIDO.test(hex)) setFondoColor(hex);
  };
  const escribirCodigo = (texto: string) => {
    const con = texto.trim().startsWith("#") ? texto.trim() : "#" + texto.trim();
    setCodigo(texto);
    if (COLOR_DE_FONDO_VALIDO.test(con)) setFondoColor(con);
  };
  const subirFondo = async (archivo?: File) => {
    if (!archivo) return;
    try {
      setFondoPropio(await reducirImagen(archivo));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo usar esa imagen");
    }
  };
  const elegir = (id: FondoChat) => setFondo(id);
  const nombreDelFondo = fondo === "propio" ? "Mi imagen" : fondo === "color" ? "Color propio" : (FONDOS.find((f) => f.id === fondo)?.nombre ?? "");
  const nombreDeLaDensidad = DENSIDADES.find((d) => d.id === densidad)?.nombre ?? "";
  const titulos: Record<Exclude<Vista, "inicio">, string> = { avisos: "Avisos", fondo: "Fondo del chat", densidad: "Densidad de la lista", tiempos: "Tiempos de respuesta" };

  return (
    <>
      <Popover
        align="end"
        label="Configuración de la bandeja"
        open={abierto}
        onOpenChange={(v) => {
          setAbierto(v);
          // Cada vez que se abre arranca en la lista de botones, no en la última pantalla que se vio.
          if (!v) setVista("inicio");
        }}
        className={cn("max-h-[85vh] max-w-[calc(100vw-1.5rem)] overflow-y-auto bg-surface p-2", vista === "inicio" ? "w-72" : "w-[22rem] p-3")}
        trigger={
          <Button variant="secondary" size="sm" aria-label="Configuración de la bandeja" title="Configuración de la bandeja" className={cn("relative gap-1.5 px-2.5", silenciado && "bg-warning/15 text-[#b45309] dark:text-warning")}>
            <Settings />
            <span className="hidden max-md:min-[480px]:inline 2xl:inline">Ajustes</span>
            {silenciado ? <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-warning ring-2 ring-surface" /> : null}
          </Button>
        }
      >
        {vista === "inicio" ? (
          <div className="space-y-0.5">
            {silencio ? <Opcion icono={silenciado ? <BellOff /> : <Bell />} titulo="Avisos" detalle={silenciado ? "Todo silenciado" : "Sonido y avisos activados"} onClick={() => setVista("avisos")} /> : null}
            <Opcion icono={<Palette />} titulo="Fondo del chat" detalle={nombreDelFondo} onClick={() => setVista("fondo")} />
            <Opcion icono={<LayoutList />} titulo="Densidad de la lista" detalle={nombreDeLaDensidad} onClick={() => setVista("densidad")} />
            {puedeCambiarTiempos ? <Opcion icono={<Timer />} titulo="Tiempos de respuesta" detalle={resumenDeTiempos(cuenta)} onClick={() => setVista("tiempos")} /> : null}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon-sm" aria-label="Volver" onClick={() => setVista("inicio")}>
                <ArrowLeft />
              </Button>
              <h3 className="text-[15px] font-bold">{titulos[vista]}</h3>
            </div>

            {vista === "avisos" && silencio ? (
              <button
                type="button"
                role="switch"
                aria-checked={silenciado}
                aria-label={silenciado ? "Activar todo" : "Silenciar todo"}
                onClick={() => change({ key: "silencio", value: silenciado ? "OFF" : "ON" })}
                className={cn("flex w-full cursor-pointer items-center gap-3 rounded-lg border-2 px-3 py-2.5 text-left transition", silenciado ? "border-warning bg-warning/15" : "border-border-input bg-surface hover:border-foreground/40")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold">{silenciado ? "Todo silenciado" : "Silenciar todo"}</span>
                  <span className="block text-[11.5px] text-muted">{silenciado ? "Toca para activar el sonido y los avisos de todos los chats" : "Apaga el sonido y los avisos de todos los chats"}</span>
                </span>
                <span aria-hidden className={cn("relative h-6 w-10 shrink-0 rounded-full transition", silenciado ? "bg-warning" : "bg-border-input")}>
                  <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", silenciado ? "left-[18px]" : "left-0.5")} />
                </span>
              </button>
            ) : null}

            {vista === "fondo" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-1.5">
                  {FONDOS.map((f) => (
                    <Muestra key={f.id} nombre={f.nombre} elegida={fondo === f.id} onClick={() => elegir(f.id)} estilo={MINIATURAS[f.id]} />
                  ))}
                  <Muestra
                    nombre="Mi imagen"
                    elegida={fondo === "propio"}
                    onClick={() => (fondoPropio ? setFondo("propio") : selectorDeFondo.current?.click())}
                    estilo={fondoPropio ? { backgroundImage: `url("${fondoPropio}")` } : undefined}
                  >
                    {fondoPropio ? null : <ImagePlus className="size-4 text-muted" />}
                  </Muestra>
                  <Muestra nombre="Color propio" elegida={fondo === "color"} onClick={() => setFondoColor(fondoColor)} estilo={{ backgroundColor: fondoColor }} />
                </div>

                <div className="space-y-2 rounded-lg border border-border bg-surface-2/60 p-2.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold">
                    <Pipette className="size-3.5 text-muted" /> Color personalizado
                  </p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colores suaves">
                    {COLORES_SUAVES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Fondo de color ${c}`}
                        aria-pressed={fondo === "color" && fondoColor === c}
                        onClick={() => elegirColor(c)}
                        className={cn("size-6 cursor-pointer rounded-full border border-border-input ring-offset-2 ring-offset-surface", fondo === "color" && fondoColor === c && "ring-2 ring-brand")}
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Elegir un color de fondo"
                      value={fondoColor}
                      onChange={(e) => elegirColor(e.target.value)}
                      className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-border-input bg-surface p-1"
                    />
                    <Input aria-label="Código del color de fondo" value={codigo} onChange={(e) => escribirCodigo(e.target.value)} placeholder="#fef3c7" maxLength={7} spellCheck={false} className="h-9 font-mono" />
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border border-border bg-surface-2/60 p-2.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold">
                    <ImagePlus className="size-3.5 text-muted" /> Imagen propia
                  </p>
                  <Button variant="secondary" size="sm" className="w-full border border-border-input" onClick={() => selectorDeFondo.current?.click()}>
                    <ImagePlus /> {fondoPropio ? "Cambiar mi imagen…" : "Subir mi imagen…"}
                  </Button>
                  {fondoPropio ? (
                    <>
                      <div className="flex items-center gap-2.5 rounded-lg bg-surface px-2 py-1.5">
                        <span aria-hidden className="size-10 shrink-0 rounded-md border border-border-input bg-cover bg-center" style={{ backgroundImage: `url("${fondoPropio}")` }} />
                        <span className="min-w-0 flex-1 text-[12.5px] leading-tight text-muted">Tu imagen está puesta como fondo</span>
                        <Button variant="ghost" size="sm" aria-label="Quitar mi imagen" title="Quitar mi imagen del fondo" onClick={() => setFondoPropio(null)} className="shrink-0 text-danger hover:text-danger">
                          <Trash2 /> Quitar
                        </Button>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-xs text-muted">
                          <span>Aclarar</span>
                          <span>Oscurecer</span>
                        </div>
                        <input type="range" min={-70} max={70} step={5} value={fondoBrillo} onChange={(e) => setFondoBrillo(Number(e.target.value))} aria-label="Aclarar u oscurecer mi imagen" className="mt-1 w-full accent-[var(--brand)]" />
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            ) : null}

            {vista === "tiempos" && puedeCambiarTiempos ? <TiemposDeRespuesta /> : null}

            {vista === "densidad" ? (
              <div role="radiogroup" aria-label="Densidad de la lista" className="grid grid-cols-3 gap-1.5">
                {DENSIDADES.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={densidad === d.id}
                    onClick={() => setDensidad(d.id)}
                    className={cn(
                      "flex cursor-pointer flex-col items-center gap-0.5 rounded-lg border-2 px-1.5 py-2 text-center transition",
                      densidad === d.id ? "border-brand bg-brand-soft text-brand" : "border-border-input bg-surface hover:border-foreground/40",
                    )}
                  >
                    <span className="text-[13px] font-semibold">{d.nombre}</span>
                    <span className={cn("text-[10.5px] leading-tight", densidad === d.id ? "text-brand/80" : "text-muted")}>{d.detalle}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </Popover>
      <input
        ref={selectorDeFondo}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Subir imagen de fondo"
        onChange={(e) => {
          void subirFondo(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
