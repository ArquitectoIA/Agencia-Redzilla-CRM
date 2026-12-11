"use client";

import { CheckCheck, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { IconoWhatsApp } from "./canal-icons";
import { Ecualizador, TimelineCliente } from "./login-decoraciones";

const VIDRIO = "border border-zinc-200 bg-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)]";
const DURACION_FRASE = 5500;

const FRASES = [
  { a: "Convierte conversaciones", b: "en ventas.", texto: "El CRM con IA que unifica tus chats, organiza tu equipo y automatiza tus ventas 24/7." },
  { a: "Atiende a tus clientes", b: "24/7 con IA.", texto: "Un agente de IA responde al instante y pasa a tu equipo cuando el cliente está listo para comprar." },
  { a: "Todos tus chats", b: "en una sola bandeja.", texto: "WhatsApp, Instagram, Messenger y tu web, organizados para que tu equipo no pierda ninguna venta." },
];

/** [C-4] Carrusel de frases: las palabras entran una a una, con contador y barras de progreso. */
export function FrasesRotativas() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % FRASES.length), DURACION_FRASE);
    return () => clearInterval(t);
  }, []);
  const f = FRASES[i]!;
  const palabras = (s: string, base: number, clase?: string) =>
    s.split(" ").map((p, k) => (
      <span key={`${i}-${base}-${k}`} className={cn("login-palabra mr-[0.28em] inline-block", clase)} style={{ animationDelay: `${(base + k) * 80}ms` }}>
        {p}
      </span>
    ));
  return (
    <div>
      <div className="min-h-[8.9rem]">
        <p className="font-display text-[2.1rem] leading-[1.08] font-extrabold text-white">
          {palabras(f.a, 0)}
          <br />
          {palabras(f.b, f.a.split(" ").length, "text-(--acento)")}
        </p>
        <p key={i} className="login-frase mx-auto mt-2.5 max-w-[26rem] text-[15px] text-zinc-300" style={{ animationDelay: "350ms" }}>
          {f.texto}
        </p>
      </div>
      <div className="mt-5 flex justify-center">
        <TimelineCliente activo={i} />
      </div>
    </div>
  );
}

const LEADS = ["Juanito quiere una demo", "María pide una cotización", "Pedro consulta precios"];
const VENTAS = [
  { t: "Ventas Cerradas", x: "+ $1.200.000" },
  { t: "Precio enviado", x: "Plan Pro · $89 USD" },
  { t: "Cotización aceptada", x: "+ $3.450.000" },
];
const RESPUESTAS = ["Demo agendada · 2 s", "Cotización enviada · 3 s", "Precios enviados · 1 s"];

const SEGUNDOS_POR_VENTANA = 4200;

/** [I-4] Las 4 ventanas flotantes salen de una en una, tenues, cada una en su lugar: entra, se queda unos segundos, se va y sigue la siguiente (datos de ejemplo). */
export function AvisosVivos() {
  const [paso, setPaso] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPaso((p) => p + 1), SEGUNDOS_POR_VENTANA);
    return () => clearInterval(t);
  }, []);
  const activo = paso % 4;
  // Cuántas veces ya le tocó a cada ventana: así cada vez que vuelve muestra un dato distinto.
  const vez = (k: number) => Math.max(0, Math.floor((paso - k) / 4)) % 3;
  const venta = VENTAS[vez(3)]!;

  const ventanas = [
    { pos: "top-[36%] left-4", nodo: <Ventana icono={<IconoWhatsApp className="size-7" />} titulo="Nuevo Lead" texto={LEADS[vez(0)]!} /> },
    { pos: "top-[50%] left-10", nodo: <Ventana icono={<CheckCheck className="size-6 text-sky-500" strokeWidth={2} />} titulo="Redzy Respondió" texto={RESPUESTAS[vez(1)]!} /> },
    { pos: "top-[43%] right-3", nodo: <Ecualizador /> },
    { pos: "top-[56%] right-4", nodo: <Ventana icono={<TrendingUp className="size-6 text-emerald-600" strokeWidth={1.75} />} titulo={venta.t} texto={venta.x} /> },
  ];
  return (
    <>
      {ventanas.map((v, k) => (
        <div
          key={k}
          aria-hidden={k !== activo}
          className={cn("absolute z-20 transition-all duration-700 ease-out", v.pos, k === activo ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-2 scale-95 opacity-0")}
        >
          <div className="login-flota relative">
            {/* [T-1] Otra ventanita difusa detrás, corrida hacia abajo y a la derecha, para dar profundidad */}
            <div aria-hidden className="absolute inset-x-3 top-4 -bottom-2 -z-10 rounded-lg bg-white/50" />
            {v.nodo}
          </div>
        </div>
      ))}
    </>
  );
}

function Ventana({ icono, titulo, texto }: { icono: React.ReactNode; titulo: string; texto: string }) {
  return (
    <div className={cn("flex items-center gap-2.5 rounded-lg px-3.5 py-2.5", VIDRIO)}>
      <span className="grid size-8 place-items-center">{icono}</span>
      <span className="text-xs leading-tight text-zinc-600">
        <b className="block text-[13px] font-semibold text-zinc-900">{titulo}</b>
        <span className="block">{texto}</span>
      </span>
    </div>
  );
}
