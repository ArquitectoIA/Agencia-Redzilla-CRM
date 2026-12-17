import { ListChecks } from "lucide-react";

const PASOS = [
  "Ten a la mano el número de WhatsApp Business que vas a conectar y entra a tu cuenta de Meta.",
  "Toca «Conectar un canal» y elige WhatsApp.",
  "Ponle un nombre que tu equipo reconozca, como «WhatsApp Ventas».",
  "Sigue las indicaciones de Meta y da permiso a Redzy.",
  "Escribe un mensaje de prueba a ese número y mira que llegue a la bandeja.",
];

/**
 * Tutorial paso a paso de «Conectar WhatsApp». Es una pieza suelta: entra a la ventana de conectar cuando B1 la renueve,
 * y mientras tanto se muestra en «Aprende».
 */
export function TutorialConexion({ className }: { className?: string }) {
  return (
    <section aria-labelledby="tutorial-conexion" className={className}>
      <h3 id="tutorial-conexion" className="flex items-center gap-2 text-sm font-semibold">
        <ListChecks className="size-4 text-brand" aria-hidden /> Cómo conectar tu WhatsApp
      </h3>
      <ol className="mt-2 space-y-2">
        {PASOS.map((paso, i) => (
          <li key={paso} className="flex items-start gap-3 text-[13px]">
            <span aria-hidden className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-semibold text-brand-foreground">
              {i + 1}
            </span>
            <span className="min-w-0 break-words">{paso}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
