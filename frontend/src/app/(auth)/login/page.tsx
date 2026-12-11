import type { Metadata } from "next";
import Image from "next/image";
import { Headset, Lock, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/brand";
import { LogoFacebook, LogoGmail, LogoInstagram, LogoMessenger, LogoMeta, LogoTiktok, LogoWeb, LogoWhatsapp } from "@/features/auth/components/canal-logos";
import { BandejaFondo, Escribir } from "@/features/auth/components/login-decoraciones";
import { AvisosVivos, FrasesRotativas } from "@/features/auth/components/login-escena";
import { AyudaFlotante, FondoDiaNoche } from "@/features/auth/components/login-extras";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

/*
 * IDEAS APLICADAS (para quitar una, borra su bloque marcado con su número):
 * — Primera lista —
 *  [1]  Logos reales de los canales (canal-icons.tsx).
 *  [4]  Frases rotativas en el panel (login-escena.tsx; mejoradas en C-4).
 *  [5]  Insignias de confianza bajo el formulario.
 *  [11] Entrada escalonada del formulario (clase login-chat + retardos).
 *  [12] Botón con estados: Ingresar → girando → éxito (login-form.tsx).
 *  [13] Campos que se iluminan al enfocarlos (login-form.tsx).
 *  [14] Sacudida suave del formulario cuando hay error (login-form.tsx + globals.css).
 *  [16] (REEMPLAZADA por K-2) Transición de salida al ingresar.
 *  [17] Avisos del panel que cambian solos, como chats en vivo (login-escena.tsx).
 * — Segunda lista (B) —
 *  [B-1]  Línea de tiempo del cliente: Lead → Respuesta → Venta (login-decoraciones.tsx).
 *  [B-4]  Si el acceso falla aparece un segundo dinosaurio con cara de «ups» y la burbuja «¡Ups!» (aquí + login-form.tsx + globals.css).
 *  [B-12] Efecto de escritura en «CRM» y «API + IA» (login-decoraciones.tsx).
 *  [B-15] Ondas de sonido: «Redzy en llamada» (login-decoraciones.tsx).
 *  [B-18] Las letras de la contraseña se enfocan al mostrar/ocultar (login-form.tsx + globals.css).
 *  [B-20] Aviso de mayúsculas activadas (login-form.tsx).
 * — Tercera lista (E) —
 *  [E-3]  «¿Olvidaste tu contraseña?» con ventana que se desliza para pedir el correo (login-form.tsx; aún sin envío real).
 *  [E-9]  Al ingresar, aviso de bienvenida con el nombre y los chats sin responder (login-form.tsx).
 *  [E-10] Fondo que cambia de tono entre día, tarde y noche según la hora (login-extras.tsx → FondoDiaNoche).
 *  [E-18] Botón flotante «¿Necesitas ayuda?» que abre WhatsApp de soporte (login-extras.tsx → AyudaFlotante).
 * — Cuarta ronda (F) —
 *  [F-1] «CRM» y «API + IA» un poco más abajo.
 *  [F-2] Avisos «Nuevo Lead» y «Redzy Respondió» más arriba y más separados (login-escena.tsx).
 *  [F-3] Íconos de los avisos con fondo gris y solo el ícono a color; «Redzy Respondió» ya no usa el robot.
 *  [F-4] Textura sutil de puntos en el fondo oscuro del panel (aquí).
 *  [F-5] La maqueta de la bandeja tiene sus 4 esquinas redondeadas, sin cortes (login-decoraciones.tsx).
 *  [G-1] El nombre de la maqueta ahora es «Juanito Gómez».
 *  [G-2] Los puntos de textura también cubren la zona del degradado de abajo.
 *  [G-3] Fondo con óvalos inclinados y puntas difuminadas en lugar de círculos (login-extras.tsx → FondoDiaNoche). Las olas se quitaron.
 *  [I-1] Puntos de textura más sutiles.
 *  [I-2] El formulario blanco se extiende por debajo del panel oscuro, como una unión entre ambas ventanas.
 *  [I-3] «Tu CRM de Confianza» separado del párrafo anterior.
 *  [I-4] Las 4 ventanas flotantes salen de una en una, tenues, cada una en su lugar (login-escena.tsx → AvisosVivos).
 *  [H-6] Tercer personaje que celebra cuando el acceso es correcto, antes de salir (aquí + login-form.tsx + globals.css).
 *  [G-4] «Redzy en llamada» más cerca de «Ventas Cerradas».
 *  [F-6] Lead, Respuesta y Venta se marcan al ritmo de las 3 frases del carrusel (login-escena.tsx).
 *  [J-1] Texto de correo y contraseña en gris oscuro (login-form.tsx).
 *  [L-1] Interfaz más grande en pantallas amplias, por pasos y ya reducida un 10 % (globals.css → zoom de .login-tarjeta).
 *  [O-1] Acceso con enlace por correo: botón «Enlace» y ventana «Entra sin contraseña» (login-form.tsx). Aún no envía: el sistema no tiene envío de correos.
 *  [O-2] Canales y sello «Meta Business Partner» centrados arriba, en blanco al 69 % (aquí). Desde [R-1] usan los logos oficiales.
 *  [R-1] Logos oficiales de WhatsApp, Instagram, TikTok, Facebook, Messenger, Gmail y Meta en la franja de arriba, en blanco (canal-logos.tsx; Web usa un globo genérico).
 *  [P-1] Pie de página: «CRM + IA + API para negocios».
 *  [P-2] Lead / Respuesta / Venta: sin puntos ni relleno cuando están apagados (solo borde) y un punto entre cada uno (login-decoraciones.tsx).
 *  [P-3] El botón «Enlace» ahora dice «Correo» y usa un ícono de correo (login-form.tsx).
 *  [S-2] Globo «¡Ups! Revisa tus datos» en rojo con texto blanco.
 *  [S-3] Ventanas flotantes con contenedor blanco y texto oscuro.
 *  [S-4] «API + IA» en rojo sobre contenedor negro.
 *  [S-5] Carrusel de frases y Lead / Respuesta / Venta un poco más grandes.
 *  [S-6] Ventanas flotantes todas blancas y sin recuadro en el ícono, ícono más grande y teléfono relleno. El degradado de abajo vuelve a su altura original.
 *  [S-7] Se quita la sombra gris que se asomaba abajo en la zona blanca: venía de las ventanas «Recupera tu acceso» y «Entra sin contraseña» escondidas (login-form.tsx).
 *  [T-1] Cada ventana flotante tiene detrás otro recuadro blanco al 50 % de opacidad, centrado y un poco más angosto, que asoma solo un poco por debajo para dar profundidad (login-escena.tsx).
 *  [Q-1] Tarjeta un poco más ancha hacia los lados (de 1200 a 1270 px) y el blanco más largo hacia la izquierda, por debajo del panel oscuro, para que la unión se vea recta (el radius exterior se mantiene).
 *  [N-1] Las esquinas izquierdas del formulario blanco también son redondeadas, donde se une con el panel oscuro.
 *  [M-1] Ventanas flotantes con esquinas menos redondeadas (login-escena.tsx, login-decoraciones.tsx).
 *  [M-2] Ventanas flotantes en gris translúcido en vez de negro.
 *  [M-3] Al ingresar, el fondo rojo, el pie y el botón de ayuda se desvanecen junto con las tarjetas (globals.css → login-main, login-pie).
 *  [M-4] Los renglones de error ocupan siempre su lugar: el formulario ya no se agranda ni se mueve (login-form.tsx).
 *  [K-1] Animaciones de «contraseña» y «todo correcto» más sutiles (globals.css → login-clave-cambia, login-celebra).
 *  [K-2] Salida «puerta doble»: la tarjeta se parte en dos y cada mitad se desliza a un lado (globals.css + login-form.tsx).
 *  [K-3] Entrada al abrir la página con más escala y más lenta y suave (globals.css → login-tarjeta-entra, login-panel-entra, login-sube, login-entra).
 * — Pedidos (C) —
 *  [C-1] Entrada del panel: desliza desde la izquierda y el personaje sube (globals.css).
 *  [C-2] «CRM» más grande, con sombra roja, y «API + IA» en etiqueta roja.
 *  [C-3] Personaje un poco más abajo.
 *  [C-4] Carrusel de frases: palabras que entran una a una, contador y barras de progreso.
 *  [C-5]  Botones de acceso con Google y Facebook (aún sin conexión). Los íconos de canales del panel se quitaron.
 *  [C-6] Maqueta de la bandeja de Redzilla detrás del personaje (login-decoraciones.tsx).
 *  [C-7] Esquinas sin borde blanco: la tarjeta ya no lleva fondo blanco; solo el formulario.
 *  [C-9]  Quitados: «Redzy IA en línea», contador 01/03 del carrusel y logos de canales de abajo. Degradado inferior más opaco.
 */

/** [5] Insignias de confianza. */
const INSIGNIAS = [
  { icon: ShieldCheck, texto: "Conexión segura" },
  { icon: Lock, texto: "Datos protegidos" },
  { icon: Headset, texto: "Soporte humano" },
];

const GRIS = "#151518";

export default function LoginPage() {
  return (
    <main
      className="login-main relative grid min-h-screen grid-rows-[1fr_auto_1fr] justify-items-center overflow-hidden bg-[#2a0508] px-3 pt-3 pb-20 sm:px-6 sm:py-2"
      style={{ "--acento": "#e52228", "--acento-claro": "color-mix(in srgb, var(--acento) 55%, white)" } as React.CSSProperties}
    >
      {/* Fondo hecho con código: manchas que se desplazan despacio · [E-10] cambia de tono según la hora */}
      <FondoDiaNoche />
      {/* [O-2] Canales en línea (solo borde), en blanco al 69 %, centrados en el espacio de arriba, con el sello de socio de Meta */}
      <div className="login-pie login-pop relative z-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 self-center px-2 py-3 text-white/[.69] lg:py-0" style={{ animationDelay: "900ms" }}>
        <ul className="flex flex-wrap items-center justify-center gap-4" aria-label="Canales disponibles">
          {[
            { n: "WhatsApp", i: <LogoWhatsapp className="size-6" /> },
            { n: "Instagram", i: <LogoInstagram className="size-6" /> },
            { n: "TikTok", i: <LogoTiktok className="size-6" /> },
            { n: "Facebook", i: <LogoFacebook className="size-6" /> },
            { n: "Messenger", i: <LogoMessenger className="size-6" /> },
            { n: "Web", i: <LogoWeb className="size-6" /> },
            { n: "Gmail", i: <LogoGmail className="size-6" /> },
          ].map((c) => (
            <li key={c.n} title={c.n}>
              {c.i}
            </li>
          ))}
        </ul>
        <span aria-hidden className="hidden h-6 w-px bg-white/[.69] sm:block" />
        <span className="inline-flex items-center gap-2 text-sm font-semibold tracking-wide">
          <LogoMeta className="h-8 w-9" /> Meta Business Partner
        </span>
      </div>

      {/* [C-7] La tarjeta no lleva fondo: el panel gris y el formulario blanco llenan cada uno su lado, sin franjas blancas en las esquinas */}
      <div className="login-tarjeta relative z-10 grid w-full max-w-[1270px] overflow-hidden rounded-[24px] shadow-[0_50px_120px_-30px_rgba(0,0,0,0.75)] lg:min-h-[min(700px,calc(100vh-9rem))] lg:grid-cols-[1.1fr_1fr]">
        <section className="login-panel relative z-10 hidden overflow-hidden rounded-r-[28px] shadow-[14px_0_36px_-18px_rgba(0,0,0,0.45)] lg:block" style={{ backgroundColor: GRIS }}>
          {/* [C-2][B-12] «CRM» grande con sombra roja y «API + IA» en etiqueta roja; el personaje queda por delante */}
          <div aria-label="CRM, API + IA" className="absolute inset-x-0 top-[4.5%] text-center select-none">
            <p aria-hidden className="relative z-[6] font-display text-[clamp(5.2rem,11.5vw,10rem)] leading-[0.8] font-extrabold tracking-tighter text-white">
              <Escribir texto="CRM" paso={140} />
            </p>
            <p aria-hidden className="relative z-[12] mt-2 inline-block rounded-lg bg-[#0b0b0d] px-3.5 py-1.5 font-display text-[clamp(1.2rem,2.4vw,2.1rem)] leading-none font-extrabold tracking-tight text-(--acento) shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)]">
              <Escribir texto="API + IA" inicio={500} paso={80} />
            </p>
          </div>

          {/* [F-4] Textura sutil de puntos sobre el fondo oscuro */}
          <div aria-hidden className="pointer-events-none absolute inset-0 z-[16] [background-image:radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1.3px)] [background-size:16px_16px] [mask-image:linear-gradient(to_bottom,rgba(0,0,0,0.55),#000_65%)]" />

          {/* [C-6] Maqueta de la bandeja detrás del personaje */}
          <BandejaFondo />

          {/* Personaje por delante · [C-1] sube al cargar · [C-3] un poco más abajo · [B-4] sacude la cabeza si falla el acceso */}
          <div className="login-dino-entra pointer-events-none absolute right-[9%] -bottom-[27%] z-10 aspect-[944/1442] h-[108%]">
            <div className="login-dino-wrap absolute inset-0">
              {/* Personaje principal */}
              <div className="login-dino-normal login-flota absolute inset-0">
                <Image src="/brand/redzy-personaje.webp" alt="Redzy, la mascota de Redzilla" fill priority sizes="420px" className="object-contain object-bottom drop-shadow-[0_0_40px_rgba(229,34,40,0.35)]" />
              </div>
              {/* [H-6] Tercer personaje: celebra cuando el acceso es correcto */}
              <div className="login-dino-exito absolute inset-0 origin-bottom scale-[1.1]">
                <Image src="/brand/redzy-exito.webp" alt="" aria-hidden fill sizes="420px" className="object-contain object-bottom drop-shadow-[0_0_40px_rgba(229,34,40,0.35)]" />
              </div>
              {/* [B-4] Segundo personaje: ocupa el mismo lugar y aparece en lugar del primero cuando falla el acceso */}
              <div className="login-dino-ups absolute inset-0 origin-bottom scale-[1.07]">
                <Image src="/brand/redzy-ups.webp" alt="" aria-hidden fill sizes="420px" className="object-contain object-bottom drop-shadow-[0_0_40px_rgba(229,34,40,0.35)]" />
              </div>
            </div>
          </div>
          <div aria-hidden className="login-exito absolute top-[22%] right-[12%] z-30 rounded-2xl rounded-br-sm bg-white px-3.5 py-1.5 text-sm font-bold text-[#17171a] shadow-xl">
            ¡Bienvenido!
          </div>
          <div aria-hidden className={`login-ups absolute top-[22%] right-[12%] z-30 rounded-2xl rounded-br-sm bg-(--acento) px-3.5 py-1.5 text-sm font-bold text-white shadow-xl`}>
            ¡Ups! Revisa tus datos
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-[36%]" style={{ backgroundImage: `linear-gradient(to top, ${GRIS} 0%, ${GRIS} 40%, ${GRIS}e6 66%, transparent)` }} />

          {/* Mensaje centrado */}
          <div className="absolute inset-x-6 bottom-14 z-20 text-center">
            <div className="mx-auto max-w-[26rem]">
              <FrasesRotativas />
            </div>
          </div>

          <AvisosVivos />
        </section>

        {/* Formulario blanco: [11] entra escalonado */}
        <section className="login-lado relative flex lg:rounded-[24px] lg:rounded-l-none flex-col justify-center overflow-hidden bg-white px-5 py-5 sm:px-12 lg:-ml-14 lg:pr-16 lg:pl-28">
          <div className="mx-auto w-full max-w-sm text-center">
            <div className="login-chat mb-2 flex justify-center">
              <Logo variant="red" className="h-12 object-center" />
            </div>
            <h1 className="login-chat font-display text-[1.9rem] leading-[1.1] font-extrabold tracking-tight text-[#17171a]" style={{ animationDelay: "80ms" }}>
              ¡Bienvenido a tu <span className="text-(--acento)">CRM!</span>
            </h1>
            <p className="login-chat mt-2 mb-3 text-sm text-zinc-600" style={{ animationDelay: "160ms" }}>
              Lleva tu negocio al siguiente nivel con inteligencia artificial y un soporte humano de calidad.
              <strong className="mt-2 block font-bold italic">Tu CRM de Confianza</strong>
            </p>
            <LoginForm />
            {/* [5] Insignias de confianza */}
            <ul className="login-chat mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-zinc-500" style={{ animationDelay: "620ms" }}>
              {INSIGNIAS.map((b) => (
                <li key={b.texto} className="inline-flex items-center gap-1.5">
                  <b.icon className="size-3.5 text-(--acento)" strokeWidth={1.75} /> {b.texto}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <p className="login-pie relative z-10 self-center text-center text-xs text-white/75">© 2027 Redzilla · CRM + IA + API para negocios. Todos los derechos reservados.</p>
      {/* [E-18] Ayuda por WhatsApp */}
      <AyudaFlotante />
    </main>
  );
}
