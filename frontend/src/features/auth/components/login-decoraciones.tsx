import { Phone } from "lucide-react";
import { IconoInstagram, IconoMessenger, IconoWhatsApp } from "./canal-icons";

/** [B-12] Efecto de escritura: cada letra aparece una tras otra (solo CSS, sin JavaScript). */
export function Escribir({ texto, inicio = 0, paso = 110, acento }: { texto: string; inicio?: number; paso?: number; acento?: string }) {
  return (
    <>
      {[...texto].map((c, i) => (
        <span key={i} className={`login-letra ${c === "+" && acento ? acento : ""}`} style={{ animationDelay: `${inicio + i * paso}ms` }}>
          {c === " " ? " " : c}
        </span>
      ))}
    </>
  );
}

/** [B-1] Línea de tiempo del cliente: Lead → Respuesta → Venta, el paso activo va al ritmo de las frases del carrusel. */
export function TimelineCliente({ activo }: { activo: number }) {
  const pasos = ["Lead", "Respuesta", "Venta"];
  return (
    <ol aria-label="Recorrido del cliente" className="flex items-center gap-1.5 text-[13px] font-semibold text-white/80">
      {pasos.map((p, i) => (
        <li key={p} className="flex items-center gap-1.5">
          <span className={`inline-flex items-center rounded-full border px-4 py-1.5 transition-colors duration-500 ${i === activo ? "border-(--acento) bg-(--acento) text-white" : "border-white/35 bg-transparent text-white/80"}`}>{p}</span>
          {i < pasos.length - 1 ? <span aria-hidden className="size-1 rounded-full bg-white/40" /> : null}
        </li>
      ))}
    </ol>
  );
}

/** [B-15] Ondas de sonido: Redzy «habla» como si atendiera una llamada. */
export function Ecualizador() {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)]">
      <span className="grid size-8 place-items-center text-emerald-600">
        <Phone className="size-6 fill-current" strokeWidth={1.5} />
      </span>
      <span className="text-xs leading-tight text-zinc-600">
        <b className="block text-[12px] font-semibold text-zinc-900">Redzy en llamada</b>
        <span className="text-[11px]">Atendiendo ahora</span>
      </span>
      <span aria-hidden className="flex h-5 items-end gap-[3px]">
        {[0, 0.2, 0.4, 0.1, 0.3].map((d, i) => (
          <span key={i} className="login-barra w-[3px] rounded-full bg-(--acento-claro)" style={{ animationDelay: `${d}s` }} />
        ))}
      </span>
    </div>
  );
}

/** [C-6] Maqueta de la bandeja de Redzilla CRM que se ve detrás del personaje (datos de ejemplo). */
export function BandejaFondo() {
  const chats = [
    { n: "Juanito Gómez", t: "¿Tienen plan anual?", h: "ahora", c: "bg-[#b45309]", canal: <IconoWhatsApp className="size-3.5" />, activo: true },
    { n: "María Vargas", t: "Gracias, quedó listo", h: "9:12", c: "bg-[#7c3aed]", canal: <IconoInstagram className="size-3.5" /> },
    { n: "Pedro Díaz", t: "¿Me envían la cotización?", h: "8:57", c: "bg-[#0e7490]", canal: <IconoMessenger className="size-3.5" /> },
  ];
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-[13%] left-[7%] z-[5] h-[330px] w-[560px] overflow-hidden rounded-[18px] border border-white/10 bg-[#1c1c21] shadow-2xl"
      
    >
      <div className="grid h-full grid-cols-[46px_200px_1fr]">
        <div className="flex flex-col items-center gap-3 bg-[#141417] py-4">
          <span className="size-7 rounded-lg bg-(--acento)" />
          {[0, 1, 2, 3].map((k) => (
            <span key={k} className="size-6 rounded-md bg-white/10" />
          ))}
        </div>
        <div className="border-r border-white/5 bg-[#18181c] p-3">
          <p className="text-[13px] font-bold text-white">Chats</p>
          <div className="mt-2 h-7 rounded-lg bg-white/5" />
          <ul className="mt-2 space-y-1">
            {chats.map((c) => (
              <li key={c.n} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${c.activo ? "bg-(--acento)/15 ring-1 ring-(--acento)/30" : ""}`}>
                <span className="relative">
                  <span className={`grid size-8 place-items-center rounded-full text-[10px] font-bold text-white ${c.c}`}>{c.n.split(" ").map((p) => p[0]).join("")}</span>
                  <span className="absolute -right-1 -bottom-1 rounded-full bg-[#18181c] p-px">{c.canal}</span>
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex justify-between text-[11px] font-semibold text-white">
                    {c.n}
                    <span className="text-[9px] font-normal text-zinc-500">{c.h}</span>
                  </span>
                  <span className="block truncate text-[10px] text-zinc-400">{c.t}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col bg-[#1c1c21]">
          <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2.5">
            <span className="grid size-7 place-items-center rounded-full bg-[#b45309] text-[10px] font-bold text-white">JP</span>
            <span className="text-[12px] leading-tight font-semibold text-white">
              Juanito Gómez<span className="block text-[10px] font-normal text-zinc-500">WhatsApp · Redzilla</span>
            </span>
          </div>
          <div className="flex flex-1 flex-col gap-2 p-3 text-[11px]">
            <span className="max-w-[78%] self-start rounded-xl rounded-bl-sm bg-white/8 px-3 py-2 text-zinc-200">¿Tienen plan anual con factura?</span>
            <span className="max-w-[78%] self-end rounded-xl rounded-br-sm bg-(--acento)/80 px-3 py-2 text-white">¡Claro! Te envío la cotización ahora mismo.</span>
            <span className="max-w-[78%] self-start rounded-xl rounded-bl-sm bg-white/8 px-3 py-2 text-zinc-200">Perfecto, quiero agendar una demo.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
