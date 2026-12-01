import type { Metadata } from "next";
import { Logo, Mascot } from "@/components/brand/brand";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#141414] lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "56px 56px" }}
        />
        <div className="pointer-events-none absolute -right-32 -bottom-40 size-[520px] rounded-full bg-[#e52228] opacity-25 blur-[120px]" />
        <Logo variant="white" className="relative h-10" />
        <div className="relative flex items-end gap-8">
          <div className="max-w-md">
            <p className="font-display text-4xl leading-tight font-extrabold text-white">
              Todos tus chats, tus ventas y tu IA <span className="text-[#e52228]">en un solo lugar.</span>
            </p>
            <p className="mt-4 text-base text-zinc-400">
              WhatsApp, Instagram, Messenger y tu web en una bandeja. Un agente de IA que atiende 24/7 y pasa a tu equipo cuando el cliente está listo para comprar.
            </p>
          </div>
          <Mascot pose="orden" size={220} className="hidden shadow-2xl ring-1 ring-white/10 xl:block" />
        </div>
        <p className="relative text-xs font-semibold tracking-[0.3em] text-zinc-500">PROBLEMAS PARA TU COMPETENCIA</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm animate-slide-up">
          <Logo className="mb-10 h-9 lg:hidden" />
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Hola de nuevo 👋</h1>
          <p className="mt-2 mb-8 text-sm text-muted">Entra a Redzy para atender a tus clientes.</p>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
