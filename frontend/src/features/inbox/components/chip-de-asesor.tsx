import { Avatar } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/**
 * Quién atiende el chat, en la fila de la lista: foto y primer nombre en una pastilla azul. Si el chat es mío sale «Tú»
 * en azul sólido, para que mis chats se distingan de un vistazo. Con asesor pero sin nombre conocido dice «Asignada».
 */
export function ChipDeAsesor({ nombre: nombreCrudo, yo }: { nombre?: string; yo?: boolean }) {
  const nombre = nombreCrudo?.trim() || undefined;
  const texto = yo ? "Tú" : nombre ? nombre.split(" ")[0] : "Asignada";
  return (
    <span
      data-testid="asesor-de-la-fila"
      title={nombre ? (yo ? `Asignada a ti (${nombre})` : `Asignada a ${nombre}`) : "Asignada"}
      className={cn("ml-auto inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-[11px] font-semibold", yo ? "bg-info text-white" : "bg-info/12 text-info")}
    >
      {nombre ? (
        <span aria-hidden className="inline-flex">
          <Avatar name={nombre} size={16} />
        </span>
      ) : null}
      {texto}
    </span>
  );
}
