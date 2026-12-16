import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { Logo } from "@/components/brand/brand";
import { AyudaFlotante, FondoDiaNoche } from "./login-extras";

/**
 * Marco de las pantallas de cuenta (crear, verificar, contraseña): el mismo fondo y la misma tarjeta del ingreso, en una
 * sola columna. En el celular la tarjeta va arriba, para que el botón quede a la vista con el teclado abierto.
 */
export function AccesoMarco({ titulo, subtitulo, conRedzy, children }: { titulo: string; subtitulo: ReactNode; conRedzy?: boolean; children: ReactNode }) {
  return (
    <main
      className="login-main relative flex min-h-dvh flex-col items-center justify-start overflow-hidden bg-[#2a0508] px-3 pt-2 pb-24 sm:justify-center sm:py-8"
      style={{ "--acento": "#e52228" } as CSSProperties}
    >
      <FondoDiaNoche />
      <section className="login-tarjeta relative z-10 w-full max-w-md rounded-[24px] bg-white px-5 py-3 text-center text-zinc-800 shadow-[0_50px_120px_-30px_rgba(0,0,0,0.75)] sm:px-10 sm:py-8">
        <div className="mx-auto w-full max-w-sm">
          {/* En celular Redzy va al lado del logo: así el botón queda a la vista con el teclado abierto. */}
          <div className="flex items-center justify-center gap-2 sm:flex-col">
            <Logo variant="red" className="h-10 object-center sm:h-12" />
            {conRedzy ? (
              <Image src="/brand/redzy-personaje.webp" alt="Redzy, la mascota de Redzilla" width={944} height={1442} priority sizes="100px" className="h-12 w-auto object-contain sm:h-24" />
            ) : null}
          </div>
          <h1 className="mt-2 font-display sm:mt-3 text-2xl leading-tight font-extrabold tracking-tight text-[#17171a]">{titulo}</h1>
          <div className="mt-1 mb-3 text-sm sm:mt-1.5 sm:mb-4 break-words text-zinc-600">{subtitulo}</div>
          {children}
        </div>
      </section>
      <AyudaFlotante />
    </main>
  );
}

/** Estilos comunes de los campos y del botón principal de estas pantallas. Letra de 16 px: el iPhone no hace zoom al tocar. */
export const CAMPO_ACCESO = "h-11 rounded-xl border-border-input bg-white text-base text-zinc-800 placeholder:text-zinc-500 focus:border-(--acento) focus:ring-(--acento)/15";
export const BOTON_ACCESO = "h-11 w-full rounded-xl bg-(--acento) text-base shadow-none hover:bg-black hover:brightness-100";
export const ENLACE_ACCESO = "inline-flex min-h-11 items-center justify-center px-2 text-sm font-semibold text-(--acento) underline-offset-2 hover:underline";
