"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Switch as SwitchPrimitive } from "radix-ui";
import { toast } from "sonner";
import Link from "next/link";
import { Bell, Check, PanelLeftClose, Settings, type LucideIcon } from "lucide-react";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { prepararSonido, sonarMensaje } from "@/features/inbox/lib/sonido";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { colorDeCuenta } from "../color-de-cuenta";
import { tituloDeRuta } from "../navigation";
import { useMenu } from "../hooks/use-menu";
import { aplicarModoCompacto } from "../modo-compacto";
import { useEstadoDelPlan } from "../hooks/use-estado-del-plan";
import { TEXTO_DEL_PLAN } from "./plan-estado";
import { ContadorDePrueba } from "./contador-de-prueba";
import { useBarra, type FuncionDeBarra } from "../store/barra.store";
import { BotonAyuda, IconoDeAyuda, VERDE_DE_AYUDA } from "./boton-ayuda";
import { BotonRedzy } from "@/features/redzy";

/** Funciones de la derecha. «Notificaciones» hace algo real (el tono de mensaje nuevo); aquí se sumarán las que se decidan. */
const FUNCIONES: { id: FuncionDeBarra; label: string; icon: LucideIcon }[] = [
  { id: "notificaciones", label: "Notificaciones", icon: Bell },
  { id: "compacto", label: "Modo Compacto", icon: PanelLeftClose },
];

/** Separador gris fino, el mismo tono que las líneas del menú lateral. */
const Separador = ({ className }: { className?: string }) => <span aria-hidden className={cn("mx-3 h-4 w-px shrink-0 bg-white/[0.16]", className)} />;

/** [Visual 3] Interruptor con un ícono dentro de la bolita. [Animación 10] Apagado, el texto y el ícono se atenúan poco a poco. */
function Interruptor({ activo, onChange, label, icon: Icono }: { activo: boolean; onChange: (v: boolean) => void; label: string; icon: LucideIcon }) {
  return (
    <SwitchPrimitive.Root
      checked={activo}
      onCheckedChange={onChange}
      aria-label={label}
      className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-white/25 transition-colors duration-500 data-[state=checked]:bg-brand"
    >
      <SwitchPrimitive.Thumb className="grid size-4 translate-x-[2px] place-items-center rounded-full bg-white text-neutral-500 shadow transition-all duration-300 data-[state=checked]:translate-x-[18px] data-[state=checked]:text-brand">
        {activo ? <Check className="size-2.5" strokeWidth={3.5} aria-hidden /> : <Icono className="size-2.5" aria-hidden />}
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
}

/**
 * Franja oscura de arriba: continúa el color del menú lateral. En rojo, la sección donde estás; en blanco,
 * el plan y el nombre de la cuenta y, al final, el número del primer canal de WhatsApp conectado. A la derecha, los interruptores.
 * Solo en pantallas grandes.
 */
export function BarraSuperior() {
  const rutaActual = usePathname();
  const titulo = tituloDeRuta(rutaActual);
  const cuenta = useActiveAccount();
  const { data: canales } = useChannels();
  const activas = useBarra((s) => s.activas);
  const cambiar = useBarra((s) => s.cambiar);
  const [copiado, setCopiado] = useState(false);
  // El número toma el color del semáforo del plan (Demo, Activo, Vence o Suspendido).
  const { estado } = useEstadoDelPlan();
  const colorDelPlan = TEXTO_DEL_PLAN[estado];
  const linea = canales?.find((c) => c.type === "WHATSAPP" && c.status === "CONNECTED" && c.displayIdentifier);
  // Solo se muestra si de verdad es un teléfono (números de 8 a 15 cifras).
  const digitos = linea?.displayIdentifier?.replace(/\D/g, "") ?? "";
  const celular = digitos.length >= 8 && digitos.length <= 15 ? formatPhone(linea?.displayIdentifier) : "";
  const { ajustes } = useMenu();

  // [Funcional 7] Un clic en el número lo copia.
  async function copiarNumero() {
    try {
      await navigator.clipboard.writeText(`+${digitos}`);
      setCopiado(true);
      toast.success("Número copiado");
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      toast.error("No se pudo copiar el número");
    }
  }

  function alCambiar(id: FuncionDeBarra, valor: boolean) {
    if (id !== "compacto") cambiar(id, valor);
    // Al encender las notificaciones suena el tono una vez, para saber cómo se oirá (y despierta el audio del navegador).
    if (id === "notificaciones" && valor) {
      prepararSonido();
      sonarMensaje();
    }
    // Modo compacto: solo contrae o abre el menú lateral principal.
    if (id === "compacto") {
      aplicarModoCompacto(valor);
    }
  }

  return (
    <header className="hidden h-[50px] shrink-0 overflow-y-hidden bg-sidebar text-[13px] font-medium [scrollbar-gutter:stable] md:block">
      {/* Mismo ancho y márgenes que el contenido de las páginas (banners, tarjetas y botones), para que los bordes queden alineados. */}
      <div className="mx-auto flex h-full w-full max-w-7xl items-center px-8">
        {/* Lo de la izquierda cede primero (el número se esconde en tableta vertical) para que lo de la derecha nunca se corte. */}
        {titulo ? <p className="shrink-0 text-brand uppercase">{titulo}</p> : null}
        {/* [Visual 6] Puntico con el color propio de la cuenta: hace de separador tras la sección. */}
        {titulo && cuenta ? <span aria-hidden className="mx-3 size-2 shrink-0 rounded-full" style={{ background: colorDeCuenta(cuenta) }} /> : null}
        {cuenta ? (
          <p className="truncate text-white">
            {cuenta.plan} - {cuenta.name}
          </p>
        ) : null}
        {cuenta && celular ? <Separador className="max-lg:hidden" /> : null}
        {celular ? (
          <button type="button" onClick={copiarNumero} title="Copiar número" className={cn("shrink-0 cursor-pointer rounded tabular transition hover:opacity-70 max-lg:hidden", colorDelPlan)}>
            {copiado ? "Copiado ✓" : celular}
          </button>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center gap-3 pl-4 text-white xl:gap-5">
          <ContadorDePrueba />
          {/* Redzy, la asistente: le pides una tarea en una frase desde cualquier pantalla (D1). */}
          {cuenta?.role !== "VIEWER" ? <BotonRedzy /> : null}
          {/* Ayuda, resaltada. En tableta (se toca con el dedo) mide 44 px; en computador, algo menos. */}
          <BotonAyuda data-tour="ayuda" className={cn("inline-flex h-11 items-center gap-2 rounded-lg px-3.5 font-bold transition hover:brightness-110 lg:h-9", VERDE_DE_AYUDA)}>
            <IconoDeAyuda />
            Ayuda
          </BotonAyuda>
          {FUNCIONES.map(({ id, label, icon: Icono }) => (
            <label key={id} className={cn("flex cursor-pointer items-center gap-2 transition-opacity duration-500", !activas[id] && "opacity-55")}>
              <Icono className="size-4" aria-hidden />
              {/* Por debajo de 1280 px no caben los nombres: quedan el ícono y el interruptor. */}
              <span className="max-xl:sr-only">{label}</span>
              <Interruptor activo={activas[id]} onChange={(v) => alCambiar(id, v)} label={label} icon={Icono} />
            </label>
          ))}
          {/* Configuración, al final de la barra (solo para quien tiene permiso). Rojo sólido cuando estás dentro. */}
          {ajustes ? (
            <>
              {/* Menos aire a cada lado del separador: el espacio entre elementos de este grupo ya es de 20 px. */}
              <Separador className="-mx-2" />
              <Link
                href={ajustes.href}
                aria-current={rutaActual.startsWith(ajustes.href) ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3 py-1 transition",
                  // Botón con borde blanco; al pasar el mouse toma el rojo sólido, igual que cuando estás dentro de Configuración.
                  rutaActual.startsWith(ajustes.href) ? "border-brand bg-brand text-white" : "border-white/70 hover:border-brand hover:bg-brand",
                )}
              >
                <Settings className="size-4" aria-hidden />
                <span className="max-xl:sr-only">{ajustes.label}</span>
              </Link>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}
