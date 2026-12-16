import type { Metadata } from "next";
import { Logo } from "@/components/brand/brand";

export const metadata: Metadata = {
  title: "Términos del servicio · Redzy",
  description: "Las condiciones para usar Redzy, la plataforma de mensajería y ventas de Redzilla.",
};

const COMPANY = "REDZILLA AGENCIA IA - DIGITAL MARKETING S.A.S";
const NIT = "901954093-7";
const ADDRESS = "Calle 11a # 25-35, Colombia";
const EMAIL = "gerencia@agenciaredzilla.com";
const UPDATED = "15 de diciembre de 2026";

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-6">
      <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

function List({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

const mail = (
  <a href={`mailto:${EMAIL}`} className="font-semibold underline underline-offset-2">
    {EMAIL}
  </a>
);

/** Página pública (sin sesión): las condiciones para usar Redzy. El tratamiento de datos vive en /privacidad. */
export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <Logo className="h-9" />
      <h1 className="font-display mt-10 text-3xl font-extrabold tracking-tight">Términos del servicio</h1>
      <p className="mt-2 text-sm text-muted">Última actualización: {UPDATED}</p>

      <Section title="1. Quién ofrece el servicio">
        <p>
          {COMPANY}, NIT {NIT}, con domicilio en {ADDRESS} (en adelante, «Redzilla»), ofrece Redzy, una plataforma para que las empresas atiendan a sus clientes por canales de mensajería
          como WhatsApp y gestionen sus ventas. Al crear una cuenta o usar Redzy aceptas estos términos en nombre propio y, si actúas por una empresa, en nombre de ella. Contacto: {mail}.
        </p>
      </Section>

      <Section title="2. Cuentas y accesos">
        <List
          items={[
            "Cada empresa tiene su propia cuenta, con sus usuarios, contactos, conversaciones y configuración separados de los de otras empresas.",
            "Quien administra la cuenta decide qué personas entran y qué pueden hacer. Es responsable de lo que hagan con su acceso.",
            "Debes dar datos verdaderos, mantener en reserva tu contraseña y las llaves de acceso de tu cuenta, y avisarnos si sospechas que alguien las usó sin permiso.",
          ]}
        />
      </Section>

      <Section title="3. Uso permitido">
        <p>Puedes usar Redzy para atender y vender a tus propios clientes. No puedes usarlo para:</p>
        <List
          items={[
            "Enviar mensajes no solicitados, engañosos, fraudulentos, ilegales o que acosen a otras personas.",
            "Escribir a personas que no te han dado su autorización cuando la ley o las reglas del canal la exigen.",
            "Intentar entrar a cuentas o datos de otras empresas, saltarse los límites del servicio o interferir con su funcionamiento.",
            "Revender o ceder el acceso a terceros sin nuestro acuerdo previo. Una agencia sí puede atender a las empresas que le dieron acceso a su cuenta.",
          ]}
        />
      </Section>

      <Section title="4. WhatsApp y otros canales de Meta">
        <p>
          Para usar WhatsApp conectas tu propia cuenta de WhatsApp Business. Ese servicio lo presta Meta y está sujeto a sus condiciones y políticas, entre ellas las de la Plataforma de
          WhatsApp Business, las de mensajería comercial y las de las plantillas de mensajes. Tú eres responsable de cumplirlas y de contar con la autorización de las personas a quienes
          escribes. Meta puede limitar, suspender o cerrar una cuenta o un número; Redzilla no controla esas decisiones ni se hace responsable de ellas.
        </p>
      </Section>

      <Section title="5. Funciones de inteligencia artificial">
        <p>
          Redzy ofrece funciones de inteligencia artificial que puedes activar o desactivar: resumir conversaciones, etiquetar contactos, sugerir respuestas o responder
          automáticamente. Estas funciones pueden equivocarse. Tú decides si las usas y cuánta supervisión humana mantienes; eres responsable de revisar lo que se envía a tus clientes.
        </p>
      </Section>

      <Section title="6. Tus datos y los de tus clientes">
        <p>
          La información que cargas o recibes en tu cuenta sigue siendo tuya. Redzilla la trata para prestarte el servicio, según se explica en la{" "}
          <a href="/privacidad" className="font-semibold underline underline-offset-2">
            política de privacidad
          </a>
          . Tú eres el responsable frente a tus clientes de que ese tratamiento esté autorizado.
        </p>
      </Section>

      <Section title="7. Disponibilidad y cambios del servicio">
        <p>
          Hacemos lo posible por mantener Redzy disponible, pero no garantizamos que funcione sin interrupciones ni errores, y puede depender de servicios de terceros como Meta, los
          proveedores de alojamiento o los de inteligencia artificial. Podemos mejorar, cambiar o retirar funciones.
        </p>
      </Section>

      <Section title="8. Suspensión y terminación">
        <p>
          Puedes dejar de usar Redzy cuando quieras. Podemos suspender o cerrar una cuenta que incumpla estos términos o ponga en riesgo la seguridad del servicio o de otras empresas.
          Al cerrar la cuenta, trataremos los datos como indica la política de privacidad.
        </p>
      </Section>

      <Section title="9. Responsabilidad">
        <p>
          Redzy se ofrece «tal como es». En la medida que la ley lo permita, Redzilla no responde por pérdidas indirectas, por la interrupción de servicios de terceros ni por el uso que
          cada empresa haga de la plataforma. Nada de lo anterior limita los derechos que la ley colombiana te reconoce.
        </p>
      </Section>

      <Section title="10. Cambios a estos términos y ley aplicable">
        <p>
          Si estos términos cambian, publicaremos la versión vigente en esta misma página con su fecha de actualización. Estos términos se rigen por las leyes de Colombia. Para cualquier
          duda escríbenos a {mail}.
        </p>
      </Section>
    </main>
  );
}
