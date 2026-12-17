import { ListChecks } from "lucide-react";

const PASOS = [
  "Ten a la mano tu número de WhatsApp y entra a tu cuenta de Facebook.",
  "En Ajustes → Canales, toca «Conectar WhatsApp». Se abre una ventana de Meta (la empresa de WhatsApp).",
  "Inicia sesión, elige o crea tu cuenta de WhatsApp Business y tu número, y confirma el código que Meta te envía.",
  "Vuelve a Redzy: verás tu número como «Conectado». No copias ni pegas nada.",
  "Escribe «hola» a ese número y mira que llegue a la bandeja.",
];

/**
 * Tutorial paso a paso de «Conectar WhatsApp». Es la misma pieza en «Conectar WhatsApp» (B1) y en «Aprende»: un solo tutorial, siempre al día.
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
