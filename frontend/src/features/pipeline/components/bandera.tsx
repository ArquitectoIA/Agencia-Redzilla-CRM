import { Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import { NOMBRE_DE_PAIS } from "../lib/pais";

/**
 * Banderas dibujadas en SVG (los emojis de bandera no se ven en Windows: salen como letras «CO», «MX»).
 * Medida 30×20. Son versiones sencillas, suficientes para reconocer el país a simple vista.
 */
type Franjas = { h?: string[]; v?: string[]; pesos?: number[]; extra?: React.ReactNode };

const BLANCO = "#fff";
const FLAGS: Record<string, Franjas> = {
  CO: { h: ["#FCD116", "#003893", "#CE1126"], pesos: [2, 1, 1] },
  MX: { v: ["#006847", BLANCO, "#CE1126"], extra: <circle cx="15" cy="10" r="2.6" fill="#8C6D31" /> },
  AR: { h: ["#74ACDF", BLANCO, "#74ACDF"], extra: <circle cx="15" cy="10" r="1.9" fill="#F6B40E" /> },
  CL: { h: [BLANCO, "#D52B1E"], extra: <><rect width="10" height="10" fill="#0039A6" /><circle cx="5" cy="5" r="1.7" fill={BLANCO} /></> },
  PE: { v: ["#D91023", BLANCO, "#D91023"] },
  EC: { h: ["#FFDD00", "#034EA2", "#ED1C24"], pesos: [2, 1, 1] },
  VE: { h: ["#FFCF00", "#00247D", "#CF142B"] },
  BO: { h: ["#D52B1E", "#F9E300", "#007934"] },
  PY: { h: ["#D52B1E", BLANCO, "#0038A8"] },
  UY: { h: [BLANCO, "#0038A8", BLANCO, "#0038A8", BLANCO, "#0038A8", BLANCO, "#0038A8", BLANCO], extra: <><rect width="11" height="11" fill={BLANCO} /><circle cx="5.5" cy="5.5" r="2.6" fill="#FCD116" /></> },
  BR: { h: ["#009C3B"], extra: <><polygon points="15,1.8 28,10 15,18.2 2,10" fill="#FFDF00" /><circle cx="15" cy="10" r="4.4" fill="#002776" /></> },
  PA: { h: [BLANCO], extra: <><rect x="15" width="15" height="10" fill="#D21034" /><rect y="10" width="15" height="10" fill="#005293" /></> },
  CR: { h: ["#002B7F", BLANCO, "#CE1126", BLANCO, "#002B7F"], pesos: [1, 1, 2, 1, 1] },
  GT: { v: ["#4997D0", BLANCO, "#4997D0"] },
  HN: { h: ["#0073CF", BLANCO, "#0073CF"] },
  SV: { h: ["#0F47AF", BLANCO, "#0F47AF"] },
  NI: { h: ["#0067C6", BLANCO, "#0067C6"] },
  DO: { h: [BLANCO], extra: <><rect width="13" height="8.5" fill="#002D62" /><rect x="17" width="13" height="8.5" fill="#CE1126" /><rect y="11.5" width="13" height="8.5" fill="#CE1126" /><rect x="17" y="11.5" width="13" height="8.5" fill="#002D62" /></> },
  CU: { h: ["#002A8F", BLANCO, "#002A8F", BLANCO, "#002A8F"], extra: <polygon points="0,0 13,10 0,20" fill="#CF142B" /> },
  PR: { h: ["#ED0A3F", BLANCO, "#ED0A3F", BLANCO, "#ED0A3F"], extra: <polygon points="0,0 13,10 0,20" fill="#0050F0" /> },
  ES: { h: ["#AA151B", "#F1BF00", "#AA151B"], pesos: [1, 2, 1] },
  FR: { v: ["#0055A4", BLANCO, "#EF4135"] },
  IT: { v: ["#009246", BLANCO, "#CE2B37"] },
  DE: { h: ["#000", "#DD0000", "#FFCE00"] },
  PT: { v: ["#006600", "#FF0000"], pesos: [2, 3], extra: <circle cx="12" cy="10" r="3" fill="#FFE000" /> },
  GB: { h: ["#012169"], extra: <><path d="M0 0L30 20M30 0L0 20" stroke={BLANCO} strokeWidth="4" /><path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" strokeWidth="1.6" /><rect x="12" width="6" height="20" fill={BLANCO} /><rect y="7" width="30" height="6" fill={BLANCO} /><rect x="13.2" width="3.6" height="20" fill="#C8102E" /><rect y="8.2" width="30" height="3.6" fill="#C8102E" /></> },
  US: { h: ["#B22234", BLANCO, "#B22234", BLANCO, "#B22234", BLANCO, "#B22234", BLANCO, "#B22234", BLANCO, "#B22234", BLANCO, "#B22234"], extra: <rect width="12" height="10.8" fill="#3C3B6E" /> },
};

function Rayas({ f }: { f: Franjas }) {
  const colores = f.h ?? f.v ?? [];
  const pesos = f.pesos ?? colores.map(() => 1);
  const suma = pesos.reduce((a, b) => a + b, 0);
  const total = f.h ? 20 : 30;
  return (
    <>
      {colores.map((c, i) => {
        const desde = (pesos.slice(0, i).reduce((a, b) => a + b, 0) * total) / suma;
        const largo = (pesos[i]! * total) / suma + 0.05;
        return f.h ? <rect key={i} y={desde} width="30" height={largo} fill={c} /> : <rect key={i} x={desde} width={largo} height="20" fill={c} />;
      })}
    </>
  );
}

/** La bandera del país, o un globo si no se reconoce (por ejemplo, una visita del chat web sin teléfono). */
export function Bandera({ iso, className }: { iso: string | null; className?: string }) {
  const f = iso ? FLAGS[iso] : undefined;
  if (!iso || !f) {
    return (
      <span role="img" aria-label="País sin identificar" title="País sin identificar" className={cn("grid h-[14px] w-[21px] shrink-0 place-items-center text-muted", className)}>
        <Globe className="size-3.5" />
      </span>
    );
  }
  const nombre = NOMBRE_DE_PAIS[iso] ?? iso;
  return (
    <svg role="img" aria-label={`País: ${nombre}`} data-pais={iso} viewBox="0 0 30 20" className={cn("h-[14px] w-[21px] shrink-0 rounded-[3px] ring-1 ring-foreground/15", className)}>
      <title>{nombre}</title>
      <Rayas f={f} />
      {f.extra}
    </svg>
  );
}
