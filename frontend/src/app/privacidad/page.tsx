import type { Metadata } from "next";
import { Logo } from "@/components/brand/brand";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description: "Cómo Redzy trata los datos personales y cómo pedir su eliminación.",
};

const COMPANY = "REDZILLA AGENCIA IA - DIGITAL MARKETING S.A.S";
const NIT = "901954093-7";
const ADDRESS = "Calle 11a # 25-35, Colombia";
const EMAIL = "gerencia@agenciaredzilla.com";
const UPDATED = "2 de diciembre de 2026";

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

/** Página pública (sin sesión): la exige Meta para publicar la aplicación de WhatsApp. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <Logo className="h-9" />
      <h1 className="font-display mt-10 text-3xl font-extrabold tracking-tight">Política de privacidad y tratamiento de datos personales</h1>
      <p className="mt-2 text-sm text-muted">Última actualización: {UPDATED}</p>

      <Section title="1. Quién es el responsable">
        <p>
          {COMPANY}, NIT {NIT}, con domicilio en {ADDRESS} (en adelante, «Redzilla»), opera Redzy, una plataforma para que las empresas atiendan a sus clientes por canales de
          mensajería como WhatsApp y gestionen sus ventas. Contacto para temas de privacidad: {mail}.
        </p>
        <p>
          Respecto de las personas que usan Redzy como equipo de una empresa, Redzilla es responsable del tratamiento. Respecto de los clientes que escriben a una empresa que usa
          Redzy, esa empresa es la responsable y Redzilla trata los datos como encargada, siguiendo sus instrucciones.
        </p>
      </Section>

      <Section title="2. Qué datos tratamos">
        <List
          items={[
            "Usuarios de la plataforma: nombre, correo, empresa, función, contraseña (guardada únicamente como huella irreversible) y registros de actividad y seguridad.",
            "Ingreso con Google: si la persona elige «Continuar con Google», Google nos entrega su nombre, su correo (que Google ya verificó) y un identificador de su cuenta de Google. Solo los usamos para crear su cuenta o reconocerla al volver a entrar; no recibimos su contraseña de Google ni leemos su correo, contactos o archivos.",
            "Ingreso con Facebook: si la persona elige «Continuar con Facebook», Facebook nos entrega su nombre, un identificador de su cuenta de Facebook y, si lo tiene, su correo. Como Facebook no garantiza que ese correo sea verificado, lo confirmamos con un código que enviamos a ese buzón antes de crear o unir una cuenta. No leemos sus publicaciones, amigos ni mensajes, y solo pedimos los permisos de nombre y correo.",
            "Contactos de las empresas: nombre, número de teléfono, nombre de usuario o identificador del canal, correo si se registra, etiquetas, notas, oportunidades y tareas de seguimiento.",
            "Conversaciones: contenido de los mensajes, fecha y hora, y estados de envío, entrega y lectura.",
            "Origen del contacto: si la persona llega desde un anuncio o un enlace, la información de esa referencia (por ejemplo, el anuncio y su identificador de clic).",
            "Datos técnicos necesarios para la sesión y la seguridad: una cookie de sesión, borradores de mensajes guardados en el navegador del usuario y, si activa las notificaciones, los datos de su navegador o celular necesarios para enviarlas.",
          ]}
        />
      </Section>

      <Section title="3. Para qué los usamos">
        <List
          items={[
            "Recibir y enviar mensajes entre las empresas y sus clientes.",
            "Organizar contactos, conversaciones, ventas, tareas e informes de cada empresa.",
            "Aplicar funciones de inteligencia artificial según la configuración de cada empresa: analizar y resumir conversaciones, calificar y etiquetar contactos, sugerir respuestas o responder automáticamente.",
            "Autenticar usuarios, prevenir abusos, dar soporte y cumplir obligaciones legales.",
          ]}
        />
        <p>No vendemos datos personales ni usamos el contenido de las conversaciones para publicidad de terceros.</p>
      </Section>

      <Section title="4. WhatsApp y otros servicios de Meta">
        <p>
          Cuando una empresa conecta WhatsApp, los mensajes pasan por la Plataforma de WhatsApp Business, de Meta. Redzy recibe de Meta el número o identificador de quien escribe,
          su nombre de perfil, el contenido del mensaje y los estados de entrega. Meta trata esos datos según sus propias políticas.
        </p>
      </Section>

      <Section title="5. Con quién se comparten">
        <List
          items={[
            "La empresa a la que la persona escribe y los usuarios autorizados de esa empresa.",
            "El personal autorizado de Redzilla que administra la plataforma y, cuando la empresa es atendida por una agencia, los miembros de esa agencia.",
            "Los sistemas que la propia empresa conecte a su cuenta, por ejemplo mediante llaves de acceso o automatizaciones que envían información a otras direcciones.",
            "Meta, para el envío y la recepción de mensajes.",
            "Proveedores de alojamiento e infraestructura que mantienen el servicio en funcionamiento.",
            "Proveedores de inteligencia artificial (como Anthropic, OpenAI, Google u OpenRouter), cuando las funciones de inteligencia artificial están en uso.",
            "Google, para el ingreso con «Continuar con Google»: al elegirlo, la persona sale a Google para identificarse y vuelve a Redzy; Google trata esos datos según su propia política.",
            "Meta (Facebook), para el ingreso con «Continuar con Facebook»: al elegirlo, la persona sale a Facebook para identificarse y vuelve a Redzy; Meta trata esos datos según su propia política. Este permiso es aparte del de la conexión de WhatsApp.",
            "Google Maps, para convertir en un punto del mapa la dirección y la ciudad que un usuario escribe al enviar una ubicación. Solo la dirección y la ciudad escritas viajan a Google: no se envía el nombre, el teléfono ni la conversación de la persona. Si lo que se escribe es el domicilio de alguien, ese texto sí llega a Google.",
            "Autoridades, cuando una norma o una orden válida lo exija.",
          ]}
        />
        <p>Algunos de estos proveedores pueden tratar los datos fuera de Colombia.</p>
      </Section>

      <Section title="6. Cuánto tiempo se conservan y cómo se protegen">
        <p>
          Los datos se conservan mientras la cuenta de la empresa esté activa y sean necesarios para las finalidades descritas, o por el tiempo que exija la ley. El acceso al
          servicio usa conexiones cifradas; además, el servicio guarda cifradas las credenciales de los canales, separa la información de cada empresa y limita el acceso según la función de cada usuario. Ningún
          sistema es infalible.
        </p>
      </Section>

      <Section title="7. Derechos de las personas">
        <p>
          Conforme a la Ley 1581 de 2012 de Colombia y sus normas complementarias, puedes conocer, actualizar, rectificar y suprimir tus datos, pedir prueba de la autorización,
          saber cómo se usan y revocar la autorización cuando proceda. Las consultas se responden en un máximo de 10 días hábiles y los reclamos en un máximo de 15 días hábiles,
          con las prórrogas que permite la ley. También puedes presentar quejas ante la Superintendencia de Industria y Comercio.
        </p>
      </Section>

      <Section id="eliminacion" title="8. Cómo pedir la eliminación de tus datos">
        <p>
          Escribe a {mail} con el asunto «Eliminación de datos», indicando tu nombre, el número o usuario con el que escribiste y la empresa con la que conversaste. Podremos pedirte
          confirmar que la información es tuya. Eliminaremos los datos, salvo los que debamos conservar por obligación legal. Si Redzilla actúa como encargada, trasladaremos la
          solicitud a la empresa responsable.
        </p>
        <p>
          Si entraste con Facebook, escribe al mismo correo con el asunto «Eliminación de datos» y dinos el correo de tu cuenta: borramos tu cuenta y el identificador de Facebook que guardamos. También puedes quitar el permiso a Redzy en la configuración de tu Facebook, en «Apps y sitios web».
        </p>
      </Section>

      <Section title="9. Cambios a esta política">
        <p>Si esta política cambia, publicaremos la versión vigente en esta misma página con su fecha de actualización.</p>
      </Section>
    </main>
  );
}
